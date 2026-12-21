import heapq
from collections import defaultdict
from math import atan2, dist

import numpy as np

from carriageways import MERGE_LANE_M
from network import Edge
from osm_tags import lanes, layer

# A face of the street graph whose unpaved inside, at game lane widths, is below ISLET_M2 is a leftover island:
# a Y junction mapped as a triangle, or a loop around a tiny square. Collapse it into one junction when every side
# is short, else drop the side that detours most while every other route keeps its way round.
ISLET_M2, FACE_M2, COLLAPSE_M, DETOUR_M = 800., 6000., 40., 400.
# A dropped side must leave each end a junction or a bend the kerbs can round; an acute V left bare earth.
BEND_MIN_DEG = 150.
# Arms of a collapsed junction run straight in from this far out; the moved node otherwise kinks them into a kerb wave.
TRIM_M = 15.


def _chains(edges: list[Edge]) -> list[list[Edge]]:
    links = defaultdict(list)
    for e in edges:
        links[e.a].append(e)
        links[e.b].append(e)
    seen: set[Edge] = set()
    chains = []
    starts = [n for n, ls in links.items() if len(ls) != 2]
    for start in sorted(starts):
        for first in links[start]:
            if first in seen:
                continue
            run, node, edge = [], start, first
            while True:
                seen.add(edge)
                run.append((edge, node))
                node = edge.b if node == edge.a else edge.a
                if len(links[node]) != 2:
                    break
                edge = links[node][0] if links[node][1] == edge else links[node][1]
                if edge in seen:
                    break
            chains.append(run)
    return [r for r in chains if r]


def _nodes(run) -> list[int]:
    edge, node = run[-1]
    return [n for _, n in run] + [edge.b if node == edge.a else edge.a]


def _faces(runs, points):
    out = defaultdict(list)
    for c, run in enumerate(runs):
        ns = _nodes(run)
        out[ns[0]].append((atan2(points[ns[1]][1] - points[ns[0]][1], points[ns[1]][0] - points[ns[0]][0]), c, 0))
        out[ns[-1]].append((atan2(points[ns[-2]][1] - points[ns[-1]][1], points[ns[-2]][0] - points[ns[-1]][0]), c, 1))
    for arms in out.values():
        arms.sort()
    used = set()
    for node0, arms in out.items():
        for _, c0, d0 in arms:
            if (c0, d0) in used:
                continue
            ring, node, c, d = [], node0, c0, d0
            for _ in range(400):
                if (c, d) in used:
                    break
                used.add((c, d))
                ns = _nodes(runs[c])
                ring.append((c, ns if d == 0 else ns[::-1]))
                node = ring[-1][1][-1]
                around = out[node]
                k = next(i for i, (_, cc, dd) in enumerate(around) if cc == c and dd == 1 - d)
                _, c, d = around[k - 1]
            if (c, d) == (c0, d0) and ring:
                yield ring


def _area(poly) -> float:
    xs, zs = poly[:, 0], poly[:, 1]
    return float(np.dot(xs, np.roll(zs, -1)) - np.dot(np.roll(xs, -1), zs)) / 2


def _island(poly, segments) -> float:
    lo, hi = poly.min(0), poly.max(0)
    gx, gz = np.meshgrid(np.arange(lo[0], hi[0], 1.) + .5, np.arange(lo[1], hi[1], 1.) + .5)
    px, pz = gx.ravel(), gz.ravel()
    inside = np.zeros(px.shape, bool)
    for (x1, z1), (x2, z2) in zip(poly, np.roll(poly, -1, 0)):
        cross = (z1 > pz) != (z2 > pz)
        inside ^= cross & (px < (x2 - x1) * (pz - z1) / np.where(z2 == z1, 1e-9, z2 - z1) + x1)
    px, pz = px[inside], pz[inside]
    for (x1, z1), (x2, z2), half in segments:
        dx, dz = x2 - x1, z2 - z1
        t = np.clip(((px - x1) * dx + (pz - z1) * dz) / max(dx * dx + dz * dz, 1e-9), 0, 1)
        keep = np.hypot(px - x1 - t * dx, pz - z1 - t * dz) > half
        px, pz = px[keep], pz[keep]
    return float(px.size)


def _half(way: dict, one_way: bool) -> float:
    count = lanes(way['tags'], one_way)[0]
    return MERGE_LANE_M * (count if one_way else max(2, count)) / 2 + .3


def _length(run, points) -> float:
    return sum(dist(points[e.a], points[e.b]) for e, _ in run)


def _directions(run) -> tuple[bool, bool]:
    ns = _nodes(run)
    forward = all(not e.one_way or e.a == n for (e, n) in run)
    backward = all(not e.one_way or e.b == n for (e, n) in run)
    return forward, backward and ns[0] != ns[-1]


def _reaches(graph, start: int, goal: int, limit: float) -> bool:
    best, heap = {start: 0.}, [(0., start)]
    while heap:
        d, n = heapq.heappop(heap)
        if n == goal:
            return True
        if d > best.get(n, 1e18) or d > limit:
            continue
        for m, w, _ in graph[n]:
            if d + w < best.get(m, 1e18):
                best[m] = d + w
                heapq.heappush(heap, (d + w, m))
    return False


def _pass(edges, points, ways, keep):
    runs = _chains(edges)
    graph = defaultdict(list)
    for c, run in enumerate(runs):
        ns, length = _nodes(run), _length(run, points)
        fw, bw = _directions(run)
        if fw:
            graph[ns[0]].append((ns[-1], length, c))
        if bw:
            graph[ns[-1]].append((ns[0], length, c))
    ends = defaultdict(list)
    for c, run in enumerate(runs):
        ns = _nodes(run)
        ends[ns[0]].append((c, ns[1]))
        ends[ns[-1]].append((c, ns[-2]))

    def opens(n: int, c: int) -> bool:
        rest = [m for k, m in ends[n] if k != c and k not in touched]
        if len(rest) != 2:
            return len(rest) > 2
        (x, z), (x1, z1), (x2, z2) = points[n], points[rest[0]], points[rest[1]]
        cos = ((x1 - x) * (x2 - x) + (z1 - z) * (z2 - z)) / max(dist((x, z), (x1, z1)) * dist((x, z), (x2, z2)), 1e-9)
        return cos <= np.cos(np.radians(BEND_MIN_DEG))

    islets = []
    for ring in _faces(runs, points):
        poly = np.array([points[n] for _, ns in ring for n in ns[:-1]], float)
        if len(poly) < 3 or not 0 < _area(poly) < FACE_M2:
            continue
        tags = [ways[e.way]['tags'] for c, _ in ring for e, _ in runs[c]]
        if any(t.get('junction') == 'roundabout' or layer(t) for t in tags) or any(n in keep for _, ns in ring for n in ns):
            continue
        segments = [(points[e.a], points[e.b], _half(ways[e.way], e.one_way)) for c, _ in ring for e, _ in runs[c]]
        island = _island(poly, segments)
        short = len({ns[0] for _, ns in ring}) >= 3 and all(_length(runs[c], points) < COLLAPSE_M for c, _ in ring)
        if island <= ISLET_M2 and (island > 0 or short):
            islets.append((island, short, ring))
    touched: set[int] = set()
    drop: set[Edge] = set()
    merge: dict[int, int] = {}
    collapsed = dropped = 0
    for _, short, ring in sorted(islets, key=lambda f: f[0]):
        cs = {c for c, _ in ring}
        corners = {ns[0] for _, ns in ring}
        if cs & touched or corners & set(merge):
            continue
        if short:
            target = min(corners)
            xs = np.mean([points[n] for n in corners], 0)
            points[target] = (float(xs[0]), float(xs[1]))
            for n in corners - {target}:
                merge[n] = target
            drop.update(e for c in cs for e, _ in runs[c])
            touched |= cs
            collapsed += 1
            continue

        def detour(c):
            ns = _nodes(runs[c])
            return -_length(runs[c], points) / max(dist(points[ns[0]], points[ns[-1]]), 1.), _length(runs[c], points)

        for c in sorted(cs, key=detour):
            ns, length = _nodes(runs[c]), _length(runs[c], points)
            fw, bw = _directions(runs[c])
            # Merged avenues (synthetic negative ids) taper their lanes off the kerb line; opening a block beside them bares earth.
            merged = any(e.way < 0 for k, _ in ends[ns[0]] + ends[ns[-1]] for e, _ in runs[k])
            if merged or ns[0] == ns[-1] or not (opens(ns[0], c) and opens(ns[-1], c)):
                continue
            pruned = defaultdict(list, {n: [(m, w, k) for m, w, k in arms if k != c and k not in touched] for n, arms in graph.items()})
            if (fw and not _reaches(pruned, ns[0], ns[-1], length + DETOUR_M)) or (bw and not _reaches(pruned, ns[-1], ns[0], length + DETOUR_M)):
                continue
            drop.update(e for e, _ in runs[c])
            touched.add(c)
            dropped += 1
            break
    kept = []
    for e in edges:
        if e in drop:
            continue
        a, b = merge.get(e.a, e.a), merge.get(e.b, e.b)
        if a != b:
            kept.append(Edge(e.way, a, b, e.one_way))
    return _straighten(kept, points, set(merge.values()), keep), collapsed, dropped


def _straighten(edges: list[Edge], points: dict, hubs: set[int], keep: set[int]) -> list[Edge]:
    links = defaultdict(list)
    for e in edges:
        links[e.a].append(e)
        links[e.b].append(e)
    drop: set[Edge] = set()
    add = []
    for hub in sorted(hubs):
        for first in links[hub]:
            run, node, edge = [], hub, first
            while True:
                run.append(edge)
                node = edge.b if node == edge.a else edge.a
                if len(links[node]) != 2 or node in keep or node in hubs or dist(points[node], points[hub]) >= TRIM_M:
                    break
                edge = links[node][0] if links[node][1] == edge else links[node][1]
            if len(run) < 2 or node == hub or any(e in drop for e in run):
                continue
            drop.update(run)
            add.append(Edge(first.way, hub, node, first.one_way) if first.a == hub else Edge(first.way, node, hub, first.one_way))
    return [e for e in edges if e not in drop] + add


def simplify_islets(edges: list[Edge], points: dict, ways: dict, keep: set[int]) -> tuple[list[Edge], int, int]:
    collapsed = dropped = 0
    for _ in range(4):
        edges, c, d = _pass(edges, points, ways, keep)
        collapsed, dropped = collapsed + c, dropped + d
        if not c + d:
            break
    return edges, collapsed, dropped


def _self_check() -> None:
    road = {'tags': {'highway': 'residential'}}
    ways = {1: road, 2: road, 3: road}
    pts = {1: (0., 0.), 2: (12., 0.), 3: (6., 10.), 4: (-100., 0.), 5: (112., 0.), 6: (6., 100.)}
    tri = [Edge(1, 1, 2, False), Edge(2, 2, 3, False), Edge(3, 3, 1, False)]
    legs = [Edge(1, 4, 1, False), Edge(1, 2, 5, False), Edge(2, 3, 6, False), Edge(1, 4, 6, False), Edge(1, 6, 5, False)]
    kept, c, d = simplify_islets(tri + legs, dict(pts), ways, set())
    assert c == 1 and not any(e in kept for e in tri) and len(kept) == len(legs), (c, d, kept)


_self_check()
