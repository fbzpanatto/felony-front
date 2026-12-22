import math
from collections import defaultdict

import numpy as np

from level_spacing import half_width
from network import PORTAL, Edge
from osm_tags import layer

LEVELS, CELL_M, SWEEPS, MOVED_ID = (0, 1, -1, 2, -2), 24., 20, 10 ** 12
SEAM, SEAM_DEPTH, JUNCTION, OFF_TAG = 8., 1.5, 24., .3
# No level sees both kerbs of a corner that a level change cuts, so the change keeps this far from the street it meets.
CORNER, CORNER_M = 10., 8.
LEVEL_M, STACKED_M, OVERLAP_M, BESIDE_M, WALL_M, SAMPLE_M = 1.2, 2.5, .8, 4., 4., 8.


def assign_levels(edges: list[Edge], ways: dict, xyz: dict, lifted: set[int], ground, natural) -> tuple[list[Edge], int, int]:
    """Pick the level each road off the ground is drawn on; returns the edges, the samples moved and the level changes.

    One level holds one pavement: roads that overlap at one height share it, roads that pass over each other never do, or
    the client bends the asphalt from one height to the other. Decks lie above the ground and tunnels under it. A change
    of level costs a seam with its own kerb ends, so each road between two junctions takes its cheapest run of levels
    given the roads around it, until none changes. Streets the grade solve left alone stay on the ground."""
    tags = lambda e: ways[e.way]['tags'] if e.way in ways else {}
    tagged = {e: layer(tags(e)) for e in edges}
    loose = [e for e in edges if PORTAL not in (e.a, e.b) and (tagged[e] or e.a in lifted and e.b in lifted)]
    half = {e: half_width(tags(e), e.one_way) for e in edges}
    at = defaultdict(list)
    for e in edges:
        at[e.a].append(e)
        at[e.b].append(e)
    nodes = sorted({n for e in loose for n in (e.a, e.b)})
    x, y, z = (np.array([xyz[n][k] for n in nodes]) / 100 for k in range(3))
    off = dict(zip(nodes, (y - ground(None, x, z)).tolist()))
    clear = dict(zip(nodes, (y - natural(None, x, z)).tolist()))
    # Both roads must feel the same cost, or two neighbours keep undoing each other's choice.
    # Two plain carriageways apart on a slope meet in a walled median, but a ramp beside its avenue needs its own level.
    pairs = {pair: (dy, gap) for e, others in stacked(loose, edges, half, xyz, BESIDE_M).items() for f, dy, gap in others
             if gap < -OVERLAP_M or tagged[e] or tagged[f] or abs(dy) > WALL_M for pair, dy in (((e, f), dy), ((f, e), -dy))}
    near = defaultdict(list)
    size = {e: math.dist(xyz[e.a][::2], xyz[e.b][::2]) / 100 for e in edges}
    for (e, f), (dy, gap) in sorted(pairs.items()):
        near[e].append((f, dy, gap, min(size[e], size[f]) / SAMPLE_M))
    # The terrain follows a street that stays on the ground, whatever the smoothed ground says beside it.
    fixed = set(edges) - set(loose)
    alone = {e: side_costs(e, tagged[e], off, clear, xyz, min((abs(dy) for f, dy, gap, _ in near[e] if f in fixed and gap < -OVERLAP_M), default=math.inf)) for e in loose}
    level = {e: 0 for e in edges}
    for e in loose:
        level[e] = min(LEVELS, key=lambda v: alone[e][v])
    # The terrain follows the ground streets: leaving them deep in the air or in a pit shows as a cliff.
    corner = corners(at, half, xyz)
    change = lambda n, a, b: 0 if a == b else SEAM + CORNER * (n in corner) + SEAM_DEPTH * (abs(off[n]) if a * b <= 0 else 0)

    def cost(e: Edge, v: int) -> float:
        return alone[e][v] + sum(share * pair_cost(dy, gap, v, level[f]) for f, dy, gap, share in near[e])

    def meet(n: int, e: Edge, v: int) -> float:
        rest = [f for f in at[n] if f != e]
        return sum(change(n, v, level[f]) * (1 if len(rest) == 1 else JUNCTION / SEAM) for f in rest)
    roads = chains(loose, at)
    for _ in range(SWEEPS):
        moved = 0
        for road in roads:
            edge, node = road
            table = [{v: cost(edge[0], v) + meet(node[0], edge[0], v) for v in LEVELS}]
            back = []
            for i in range(1, len(edge)):
                step = {v: min(LEVELS, key=lambda u: table[-1][u] + change(node[i], u, v)) for v in LEVELS}
                table.append({v: table[-1][step[v]] + change(node[i], step[v], v) + cost(edge[i], v) for v in LEVELS})
                back.append(step)
            v = min(LEVELS, key=lambda u: table[-1][u] + meet(node[-1], edge[-1], u))
            for i in range(len(edge) - 1, -1, -1):
                moved += level[edge[i]] != v
                level[edge[i]] = v
                v = back[i - 1][v] if i else v
        if not moved:
            break
    result = [e if level[e] == tagged[e] else relabel(e, level[e], ways) for e in edges]
    seams = sum(len({level[e] for e in es}) > 1 for es in at.values())
    return result, sum(a != b for a, b in zip(edges, result)), seams


def corners(at: dict, half: dict, xyz: dict) -> set[int]:
    """The samples of each road that lie within the pavement or the kerb returns of a junction ahead."""
    found = set()
    for hub, arms in at.items():
        if len(arms) < 3:
            continue
        for first in arms:
            reach = max(half[e] for e in arms if e != first) + CORNER_M
            edge, node, run = first, hub, 0.
            while True:
                node = edge.b if node == edge.a else edge.a
                run += math.dist(xyz[edge.a][::2], xyz[edge.b][::2]) / 100
                if run >= reach or len(at[node]) != 2:
                    break
                found.add(node)
                edge = at[node][0] if at[node][1] == edge else at[node][1]
    return found


def side_costs(e: Edge, tag: int, off: dict, clear: dict, xyz: dict, street: float) -> dict[int, float]:
    """What it costs to draw this sample on each level by itself: a deck in the ground, a tunnel in the air."""
    length = math.dist(xyz[e.a][::2], xyz[e.b][::2]) / 1000
    here = (off[e.a] + off[e.b]) / 2
    # A deck above its street but still under the natural hill would be pierced by the terrain.
    above = min(here, (clear[e.a] + clear[e.b]) / 2)
    side = {0: 1.2 * max(0, min(abs(here), street) - LEVEL_M), 1: 2.5 * max(0, .5 - above), -1: 2.5 * max(0, 1.5 + here)}
    return {v: length * (side[(v > 0) - (v < 0)] + (OFF_TAG if v != tag else 0) + (.1 if abs(v) == 2 != abs(tag) else 0)) for v in LEVELS}


def pair_cost(dy: float, gap: float, v: int, w: int) -> float:
    """Two pavements `dy` metres apart in height with `gap` between their edges, on levels v (this one) and w."""
    apart = min(1, max(0, (abs(dy) - LEVEL_M) / (STACKED_M - LEVEL_M)))
    if v == w:
        return apart * (3 + dy * dy / 2) * min(1, (BESIDE_M - gap) / BESIDE_M)
    if gap > -OVERLAP_M:
        return 0
    if apart and (v > w) != (dy > 0):
        return 6 + abs(dy)
    return 3 * (1 - apart)


def stacked(loose: list[Edge], edges: list[Edge], half: dict, xyz: dict, within: float = -OVERLAP_M) -> dict[Edge, list[tuple[Edge, float, float]]]:
    """For each loose sample, the nearest sample of every other road whose edge comes within reach, the height between them and the gap."""
    flat = lambda e: (*(xyz[e.a][k] / 100 for k in (0, 1, 2)), *(xyz[e.b][k] / 100 for k in (0, 1, 2)))
    grid = defaultdict(list)
    for f in edges:
        x, _, z, u, _, w = flat(f)
        for i in range(math.floor((min(x, u) - half[f]) / CELL_M), math.floor((max(x, u) + half[f]) / CELL_M) + 1):
            for j in range(math.floor((min(z, w) - half[f]) / CELL_M), math.floor((max(z, w) + half[f]) / CELL_M) + 1):
                grid[i, j].append(f)
    found = defaultdict(list)
    for e in loose:
        x, y, z, u, v, w = flat(e)
        px, py, pz = (x + u) / 2, (y + v) / 2, (z + w) / 2
        reach = math.ceil((half[e] + max(0, within)) / CELL_M)
        ci, cj = math.floor(px / CELL_M), math.floor(pz / CELL_M)
        best: dict[int | Edge, tuple[float, Edge, float]] = {}
        for f in sorted({f for i in range(-reach, reach + 1) for j in range(-reach, reach + 1) for f in grid[ci + i, cj + j]}):
            if {e.a, e.b} & {f.a, f.b}:
                continue
            a, b, c, p, q, r = flat(f)
            span = (p - a) ** 2 + (r - c) ** 2
            k = ((px - a) * (p - a) + (pz - c) * (r - c)) / span if span else -1
            on = min(1, max(0, k))
            qx, qy, qz = a + on * (p - a), b + on * (q - b), c + on * (r - c)
            gap, dy = math.hypot(px - qx, pz - qz) - half[e] - half[f], py - qy
            if not -.05 <= k <= 1.05:
                # Ahead counts only at another height than this road's own slope leads to, and never for its own next samples.
                dy += ((qx - px) * (u - x) + (qz - pz) * (w - z)) * (v - y) / ((u - x) ** 2 + (w - z) ** 2 or 1)
                if within < 0 or abs(dy) < STACKED_M:
                    continue
            key = f.way if -.05 <= k <= 1.05 else f
            if gap < best.get(key, (within,))[0]:
                best[key] = (gap, f, dy)
        found[e] = [(f, dy, gap) for gap, f, dy in best.values()]
    return found


def chains(loose: list[Edge], at: dict) -> list[tuple[list[Edge], list[int]]]:
    """The loose samples as roads between junctions: edges in driving order and the nodes around them."""
    free, seen, found = set(loose), set(), []
    follow = lambda n, e: next((f for f in at[n] if f != e and f in free and f not in seen), None) if len(at[n]) == 2 else None
    for start in loose:
        if start in seen:
            continue
        seen.add(start)
        edge, node = [start], [start.a, start.b]
        for end in (-1, 0):
            while (f := follow(node[end], edge[end])) is not None:
                seen.add(f)
                n = f.b if f.a == node[end] else f.a
                edge.insert(len(edge) if end else 0, f)
                node.insert(len(node) if end else 0, n)
        found.append((edge, node))
    return found


def relabel(e: Edge, to: int, ways: dict) -> Edge:
    wid = (MOVED_ID + abs(e.way)) * 10 + to + 5
    if wid not in ways:
        plain = {k: v for k, v in ways[e.way]['tags'].items() if k not in ('bridge', 'tunnel', 'layer')}
        ways[wid] = {**ways[e.way], 'id': wid, 'tags': {**plain, **({'layer': str(to)} if to else {})}}
    return Edge(wid, e.a, e.b, e.one_way)
