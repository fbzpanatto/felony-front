import math
from collections import Counter, defaultdict

import numpy as np

from network import Edge, round_trip
from portal import PORTALS
from osm_tags import lanes, layer

DIVIDED = {'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential'}
MERGE_GAP_M, MERGE_SNAP_M, MERGE_SNAP_REACH_M, MERGE_LANE_M, MERGE_KEEP_OUT_M, MEDIAN_MIN_M = 28., 4., 15., 5.94, 40., 2.
MERGE_RETRY_M = 60.


def chains(edges: list[Edge]) -> list[list[Edge]]:
    """Split directed edges into simple runs that break at every fork and merge."""
    out, into = defaultdict(list), defaultdict(list)
    for e in edges:
        out[e.a].append(e)
        into[e.b].append(e)
    through = lambda n: len(out[n]) == 1 and len(into[n]) == 1
    runs = []
    for e in edges:
        if through(e.a):
            continue
        run = [e]
        while through(run[-1].b):
            run.append(out[run[-1].b][0])
        runs.append(run)
    return runs


def consolidate(edges: list[Edge], points: dict, ways: dict) -> tuple[list[Edge], int]:
    """Merge opposite one-way carriageways of one avenue into a single two-way road on their midline.

    A merge that leaves one-way fragments without a way back is undone around them and the pass reruns."""
    banned: set[int] = set()
    while True:
        moved, extra = dict(points), dict(ways)
        result, merged, dropped = merge_pass(edges, moved, extra, banned)
        near = {n for e in edges for n in (e.a, e.b)
                if any(math.dist(points[n], moved[m]) < MERGE_RETRY_M for d in dropped for m in (d.a, d.b))}
        if not dropped or near <= banned:
            break
        banned |= near
    print(f'{len(dropped)} edges left unreachable by the merge, {len(banned)} nodes kept apart')
    points.clear()
    points.update(moved)
    ways.update(extra)
    return [e for e in result if e not in dropped], merged


def merge_pass(edges: list[Edge], points: dict, ways: dict, banned: set[int]) -> tuple[list[Edge], int, list[Edge]]:
    def mergeable(e: Edge) -> bool:
        t = ways[e.way]['tags'] if e.way > 0 else {}
        return (e.one_way and t.get('highway') in DIVIDED and not layer(t)
                and t.get('junction') not in ('roundabout', 'circular'))

    def unit(e: Edge) -> tuple[float, float]:
        (x, y), (u, v) = points[e.a], points[e.b]
        length = math.hypot(u - x, v - y)
        return (u - x) / length, (v - y) / length

    pinned = set(PORTALS) | {n for e in edges if e.way > 0 and layer(ways[e.way]['tags']) for n in (e.a, e.b)}
    near_structure = set()
    for n in pinned:
        x, y = points[n]
        near_structure.add((math.floor(x / MERGE_KEEP_OUT_M), math.floor(y / MERGE_KEEP_OUT_M)))
    clear = lambda n: all((math.floor(points[n][0] / MERGE_KEEP_OUT_M) + a, math.floor(points[n][1] / MERGE_KEEP_OUT_M) + b)
                          not in near_structure for a in (-1, 0, 1) for b in (-1, 0, 1))
    cand = [e for e in edges if mergeable(e) and clear(e.a) and clear(e.b)]
    cell = MERGE_GAP_M
    grid = defaultdict(list)
    for e in cand:
        (x, y), (u, v) = points[e.a], points[e.b]
        for i in range(math.floor(min(x, u) / cell), math.floor(max(x, u) / cell) + 1):
            for j in range(math.floor(min(y, v) / cell), math.floor(max(y, v) / cell) + 1):
                grid[i, j].append(e)
    partner: dict[int, tuple[float, tuple[float, float], Edge]] = {}
    for e in cand:
        tx, ty = unit(e)
        name = ways[e.way]['tags'].get('name')
        for n in (e.a, e.b):
            if n in pinned or n in banned:
                continue
            x, y = points[n]
            i, j = math.floor(x / cell), math.floor(y / cell)
            for f in {f for a in (-1, 0, 1) for b in (-1, 0, 1) for f in grid[i + a, j + b]}:
                if n in (f.a, f.b) or f.a in pinned and f.b in pinned:
                    continue
                other = ways[f.way]['tags'].get('name')
                fx, fy = unit(f)
                if fx * tx + fy * ty > -.85 or (name and other and name != other):
                    continue
                (p, q), (r, w) = points[f.a], points[f.b]
                k = max(0., min(1., ((x - p) * (r - p) + (y - q) * (w - q)) / ((r - p) ** 2 + (w - q) ** 2)))
                cx, cy = p + k * (r - p), q + k * (w - q)
                gap = math.hypot(cx - x, cy - y)
                lateral = tx * (cy - y) - ty * (cx - x)
                touching = (lanes(ways[e.way]['tags'], True)[0] + lanes(ways[f.way]['tags'], True)[0]) * MERGE_LANE_M / 2 + MEDIAN_MIN_M
                if gap > min(MERGE_GAP_M, touching) or lateral < .8 * gap or (n in partner and partner[n][0] <= gap):
                    continue
                partner[n] = (gap, ((x + cx) / 2, (y + cy) / 2), f)
    parent = {n: n for n in partner}

    def root(n: int) -> int:
        while parent[n] != n:
            parent[n] = parent[parent[n]]
            n = parent[n]
        return n

    for e in cand:
        if e.a in partner and e.b in partner:
            parent[root(e.a)] = root(e.b)
    for n, (_, _, f) in partner.items():
        for m in (f.a, f.b):
            if m in partner:
                parent[root(n)] = root(m)
    groups = defaultdict(list)
    for n in partner:
        groups[root(n)].append(n)
    remap, removed, added, merged = {}, set(), [], 0
    skipped, owner, absorbed, named, snapped = Counter(), {}, set(), {}, 0
    synthetic = min([0, *ways]) - 1

    def resolve(n: int) -> int:
        while remap.get(n, n) != n:
            n = remap[n]
        return n

    degree = Counter(n for e in edges for n in (e.a, e.b))
    for nodes in groups.values():
        members = set(nodes)
        inner = [e for e in cand if e.a in members and e.b in members]
        if len(inner) < 2:
            skipped['short'] += 1
            continue
        ref = unit(inner[0])
        forward = [e for e in inner if unit(e)[0] * ref[0] + unit(e)[1] * ref[1] > 0]
        backward = [e for e in inner if e not in forward]
        for chain in chains(forward):
            on_chain = set(chain)
            near = {n for n in members if partner[n][2] in on_chain}
            ends = {e.a for e in chain} | {e.b for e in chain}
            group_nodes = ends | near
            other = [e for e in backward if e.a in near and e.b in near and e not in removed]
            if len(chain) < 2 or not other:
                skipped['unpaired chain'] += 1
                continue
            line = [partner[chain[0].a][1] if chain[0].a in partner else points[chain[0].a],
                    *(partner[e.b][1] if e.b in partner else points[e.b] for e in chain)]
            run = np.cumsum([0., *(math.dist(p, q) for p, q in zip(line, line[1:]))])

            def station(point: tuple[float, float]) -> float:
                best, at = math.inf, 0.
                for k, (p, q) in enumerate(zip(line, line[1:])):
                    dx, dy = q[0] - p[0], q[1] - p[1]
                    t = max(0., min(1., ((point[0] - p[0]) * dx + (point[1] - p[1]) * dy) / max(dx * dx + dy * dy, 1e-9)))
                    d = math.dist(point, (p[0] + t * dx, p[1] + t * dy))
                    if d < best:
                        best, at = d, run[k] + t * (run[k + 1] - run[k])
                return at

            middle = {n: partner[n][1] if n in partner else points[n] for n in group_nodes}
            ordered = sorted(group_nodes, key=lambda n: station(middle[n]))
            reps, group = [], []
            for n in ordered + [None]:
                if group and (n is None or station(middle[n]) - station(middle[group[0]]) > MERGE_SNAP_M):
                    # The runs on both sides of a crossing share its nodes and must end on the same one.
                    roots = {resolve(m) for m in group}
                    rep = max(roots, key=lambda m: (degree[m], -m))
                    points[rep] = tuple(np.mean([middle[m] for m in group], axis=0))
                    remap.update({m: rep for m in roots.union(group)})
                    owner.update({m: merged for m in group})
                    reps.append(rep)
                    group = []
                if n is not None:
                    group.append(n)
            absorbed.update(e for e in inner)
            back = Counter(e.way for e in other).most_common(1)[0][0]
            removed.update(chain)
            removed.update(other)
            spans = [(station(middle[e.a]), station(middle[e.b]), e.way) for e in chain]
            for a, b in zip(reps, reps[1:]):
                at = (station(points[a]) + station(points[b])) / 2
                way = min(spans, key=lambda r: 0 if r[0] <= at <= r[1] else min(abs(at - r[0]), abs(at - r[1])))[2]
                if (way, back) not in named:
                    tags = dict(ways[way]['tags'])
                    tags.update(oneway='no', lanes=str(lanes(tags, True)[0] + lanes(ways[back]['tags'], True)[0]))
                    ways[synthetic] = dict(tags=tags, nodes=[])
                    named[way, back] = synthetic
                    synthetic -= 1
                added.append(Edge(named[way, back], a, b, False))
            merged += 1

    # Slip lanes, U-turn crossovers and lane fragments left inside the merged pavement snap onto it.
    reps = {resolve(n) for e in added for n in (e.a, e.b)}
    footprint = defaultdict(list)
    for e in added:
        a, b = resolve(e.a), resolve(e.b)
        half = lanes(ways[e.way]['tags'], False)[0] * MERGE_LANE_M / 2 + 1.5
        (x, y), (u, v) = points[a], points[b]
        for i in range(math.floor(min(x, u) / 20) - 1, math.floor(max(x, u) / 20) + 2):
            for j in range(math.floor(min(y, v) / 20) - 1, math.floor(max(y, v) / 20) + 2):
                footprint[i, j].append((a, b, half))
    for n in {n for e in edges for n in (e.a, e.b)} - reps - PORTALS - pinned:
        x, y = points[resolve(n)]
        best = None
        for a, b, half in footprint[math.floor(x / 20), math.floor(y / 20)]:
            (p, q), (r, w) = points[a], points[b]
            k = max(0., min(1., ((x - p) * (r - p) + (y - q) * (w - q)) / max((r - p) ** 2 + (w - q) ** 2, 1e-9)))
            if math.hypot(p + k * (r - p) - x, q + k * (w - q) - y) > half:
                continue
            for m in (a, b):
                d = math.dist(points[m], (x, y))
                if d <= MERGE_SNAP_REACH_M and (best is None or d < best[0]):
                    best = (d, m)
        if best:
            remap[n] = best[1]
            snapped += 1

    result, seen = [], set()
    for e in added:
        a, b = resolve(e.a), resolve(e.b)
        if a != b and frozenset((a, b)) not in seen:
            seen.add(frozenset((a, b)))
            result.append(e._replace(a=a, b=b))
    for e in edges:
        if e in removed:
            continue
        a, b = resolve(e.a), resolve(e.b)
        if a == b or frozenset((a, b)) in seen or (e in absorbed and e.a in remap and e.b in remap):
            continue
        if (e.way, a, b) not in seen:
            seen.add((e.way, a, b))
            result.append(e._replace(a=a, b=b))
    print('carriageway groups skipped:', dict(skipped), f'{snapped} nodes snapped onto merged avenues')
    connected = round_trip(result)
    return result, merged, [e for e in result if e.a not in connected or e.b not in connected]
