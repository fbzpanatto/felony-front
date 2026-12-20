import heapq
import math
from collections import defaultdict

from network import PORTAL, Edge
from deck_profile import smooth_decks
from level_spacing import half_width
from osm_tags import layer

CLEAR_OVER_M, CLEAR_UNDER_M, RAMP_GRADE, RAMP_REACH_M = 6.5, 7., .10, 150.
BESIDE_M = 14.


def crossings(edges: list[Edge], level, xyz: dict):
    """Plan-view crossings between edges on different levels, without a shared node."""
    grid = defaultdict(list)
    for e in edges:
        (x, _, z), (u, _, w) = xyz[e.a], xyz[e.b]
        for i in range(math.floor(min(x, u) / 5000), math.floor(max(x, u) / 5000) + 1):
            for j in range(math.floor(min(z, w) / 5000), math.floor(max(z, w) / 5000) + 1):
                grid[i, j].append(e)
    found = set()
    for cell in grid.values():
        for k, e in enumerate(cell):
            for f in cell[k + 1:]:
                if level(e) == level(f) or {e.a, e.b} & {f.a, f.b}:
                    continue
                (x, _, z), (u, _, w) = xyz[e.a], xyz[e.b]
                (p, _, r), (q, _, v) = xyz[f.a], xyz[f.b]
                den = (u - x) * (v - r) - (w - z) * (q - p)
                if not den:
                    continue
                t = ((p - x) * (v - r) - (r - z) * (q - p)) / den
                o = ((p - x) * (w - z) - (r - z) * (u - x)) / den
                if 0 <= t <= 1 and 0 <= o <= 1:
                    found.add((e, t, f, o) if level(e) > level(f) else (f, o, e, t))
    return found


def overlaps(edges: list[Edge], level, xyz: dict, reach, touching: bool = False) -> set:
    """Edges on different levels whose pavements lie over each other without crossing: a deck along a street below."""
    grid = defaultdict(list)
    for e in edges:
        (x, _, z), (u, _, w) = xyz[e.a], xyz[e.b]
        grid[math.floor((x + u) / 10000), math.floor((z + w) / 10000)].append(e)
    found = set()
    for (i, j), cell in grid.items():
        for e in cell:
            if not level(e):
                continue
            (x, _, z), (u, _, w) = xyz[e.a], xyz[e.b]
            mx, mz = (x + u) / 2, (z + w) / 2
            for f in (f for a in (-1, 0, 1) for b in (-1, 0, 1) for f in grid.get((i + a, j + b), ())):
                if level(f) == level(e) or {e.a, e.b} & {f.a, f.b}:
                    continue
                (p, _, r), (q, _, v) = xyz[f.a], xyz[f.b]
                length = (q - p) ** 2 + (v - r) ** 2
                o = min(1., max(0., ((mx - p) * (q - p) + (mz - r) * (v - r)) / length)) if length else 0.
                # Centre line inside the other pavement: true stacking. Game lanes are wider than real ones, so touching
                # pavements are often just neighbours side by side.
                limit = reach(e) + reach(f) if touching else max(reach(e), reach(f))
                if math.hypot(p + o * (q - p) - mx, r + o * (v - r) - mz) < limit - 100:
                    found.add((e, .5, f, o) if level(e) > level(f) else (f, o, e, .5))
    return found


def structures(edges: list[Edge], ways: dict, xyz: dict) -> tuple[dict, set[int], list[str]]:
    """Grade-separate bridges and tunnels: solve each connected structure as one graph between its abutments."""
    level = {e.way: layer(ways[e.way]['tags']) if e.way > 0 else 0 for e in edges}
    adjacent = defaultdict(set)
    graded = set()
    for e in edges:
        adjacent[e.a].add(e.b)
        adjacent[e.b].add(e.a)
        if not level[e.way]:
            graded.update((e.a, e.b))
    free = {n for e in edges if level[e.way] for n in (e.a, e.b) if n not in graded and n != PORTAL}
    abutments = {n for e in edges if level[e.way] for n in (e.a, e.b) if n not in free}
    for end in sorted(abutments):
        # Embankment ramps are mapped as ordinary road: free the approach up to the last junction.
        prev = next((n for n in adjacent[end] if n in free), None)
        node, length = end, 0.
        while prev is not None and len(adjacent[node]) == 2 and node != PORTAL and length < RAMP_REACH_M:
            nxt = next(n for n in adjacent[node] if n != prev)
            if nxt in free or nxt in abutments:
                break
            free.add(node)
            length += math.dist(xyz[node][::2], xyz[nxt][::2]) / 100
            prev, node = node, nxt
    height = {n: xyz[n][1] / 100 for n in adjacent}
    run = lambda a, b: math.dist(xyz[a][::2], xyz[b][::2]) / 100
    for _ in range(400):
        # Harmonic interpolation between the fixed abutments.
        for n in free:
            links = adjacent[n]
            weights = [1 / max(run(n, m), .5) for m in links]
            height[n] = sum(w * height[m] for w, m in zip(weights, links)) / sum(weights)
    # Ramps mapped as plain road take their structure's level, or two approaches crossing without a node meet at grade.
    reached = {n: level[e.way] for e in edges if level[e.way] for n in (e.a, e.b)}
    frontier = list(reached)
    while frontier:
        n = frontier.pop()
        for m in adjacent[n]:
            if m in free and m not in reached:
                reached[m] = reached[n]
                frontier.append(m)
    lvl = lambda e: level[e.way] or (reached.get(e.a, 0) if e.a in free and e.b in free else 0)
    found = crossings(edges, lvl, xyz)
    tags = lambda e: ways[e.way]['tags'] if e.way in ways else {}
    # Only mapped bridges and tunnels: an approach on plain road would rise beside the street it shares pavement with.
    lapped = overlaps(edges, lambda e: level[e.way], xyz, lambda e: half_width(tags(e), tags(e).get('oneway') == 'yes') * 100)
    low, high = {}, {}
    # Overlaps only bound the structure; a street is trenched or humped only where it really crosses.
    for top, t, bottom, o in found | lapped:
        top_y = lambda e, k: height[e.a] + k * (height[e.b] - height[e.a])
        for target, other, k, sign in ((top, bottom, t, 1), (bottom, top, o, -1)):
            for n, share in ((target.a, k), (target.b, 1 - k)):
                if n not in free:
                    continue
                clear = CLEAR_OVER_M if sign > 0 else CLEAR_UNDER_M
                other_k = o if sign > 0 else t
                bound = (top_y(other, other_k) + sign * clear) - sign * RAMP_GRADE * share * run(target.a, target.b)
                if sign > 0 and lvl(other) < lvl(target):
                    low[n] = max(low.get(n, -math.inf), bound)
                elif sign < 0 and lvl(target) < 0:
                    high[n] = min(high.get(n, math.inf), bound)
    def cone(bounds: dict, sign: int, movable) -> dict:
        best = {n: sign * v for n, v in bounds.items()}
        queue = [(-v, n) for n, v in best.items()]
        heapq.heapify(queue)
        while queue:
            value, n = heapq.heappop(queue)
            value = -value
            if value < best.get(n, -math.inf):
                continue
            for m in adjacent[n]:
                if movable(m) and value - RAMP_GRADE * run(n, m) > best.get(m, -math.inf):
                    best[m] = value - RAMP_GRADE * run(n, m)
                    heapq.heappush(queue, (-best[m], m))
        return {n: sign * v for n, v in best.items()}
    floor, ceiling = cone(low, 1, free.__contains__), cone(high, -1, free.__contains__)
    anchors = {m: height[m] for n in free for m in adjacent[n] if m not in free}
    reach_up, reach_down = cone(anchors, -1, free.__contains__), cone(anchors, 1, free.__contains__)
    def bounds(n: int, h: float) -> float:
        top = min(floor.get(n, -math.inf), reach_up.get(n, math.inf))
        bottom = max(ceiling.get(n, math.inf), reach_down.get(n, -math.inf))
        h = min(max(h, reach_down.get(n, -math.inf)), reach_up.get(n, math.inf))
        return min(max(h, top), bottom)
    for n in free:
        height[n] = bounds(n, height[n])
    sign = {n: 1 if level[e.way] > 0 else -1 for e in edges if level[e.way] for n in (e.a, e.b)}
    smooth_decks(free, adjacent, height, run, sign, bounds)
    # Where a structure has no room for its ramps, the road on the other side moves: a trench or a hump.
    moved, sunk = set(), set()
    to_structure = {n: 0. for n in free | abutments}
    queue = [(0., n) for n in to_structure]
    heapq.heapify(queue)
    while queue:
        d, n = heapq.heappop(queue)
        for m in adjacent[n]:
            if d <= to_structure[n] and d + run(n, m) < to_structure.get(m, math.inf) and d + run(n, m) < 300:
                to_structure[m] = d + run(n, m)
                heapq.heappush(queue, (to_structure[m], m))
    for _ in range(3):
        sink, lift = {}, {}
        for top, t, bottom, o in found:
            gap = (height[top.a] + t * (height[top.b] - height[top.a])) - (height[bottom.a] + o * (height[bottom.b] - height[bottom.a]))
            clear = CLEAR_UNDER_M if lvl(bottom) < 0 else CLEAR_OVER_M
            if gap >= clear - .05:
                continue
            target, bounds, sign = (bottom, sink, -1) if lvl(top) > 0 or not lvl(bottom) else (top, lift, 1)
            for n in (target.a, target.b):
                if n != PORTAL:
                    value = height[n] + sign * (clear - gap + .1)
                    bounds[n] = max(bounds.get(n, -math.inf), value) if sign > 0 else min(bounds.get(n, math.inf), value)
        if not sink and not lift:
            break
        ground = lambda n: n != PORTAL and n in graded
        # A carriageway never sinks or rises alone: the street beside it follows, or their kerbs clash.
        # Within ramp reach of a structure, only as deep as the ramp grade lets the road get back to it.
        room = lambda n: RAMP_GRADE * .4 * max(0., to_structure.get(n, math.inf) - 20)
        beside(sink, min, ground, xyz, adjacent, lambda m, v: max(v, height[m] - room(m)))
        beside(lift, max, ground, xyz, adjacent, lambda m, v: min(v, height[m] + room(m)))
        down, up = cone(sink, -1, ground), cone(lift, 1, ground)
        for n, v in down.items():
            if v < height[n] - .01:
                height[n], _ = v, moved.add(n)
                sunk.add(n)
        for n, v in up.items():
            if v > height[n] + .01:
                height[n], _ = v, moved.add(n)
    # A trench or hump that reaches a ramp (ramp samples on plain road are both free and ground) drags the ramp along.
    follow = lambda n: n in free and n not in moved
    for n, v in cone({n: height[n] for n in sunk}, -1, follow).items():
        height[n] = min(height[n], v)
    for n, v in cone({n: height[n] for n in moved - sunk}, 1, follow).items():
        height[n] = max(height[n], v)
    problems = []
    changed = free | moved
    for e in edges:
        if e.a in changed or e.b in changed:
            grade = abs(height[e.a] - height[e.b]) / max(run(e.a, e.b), 1e-6)
            if grade > RAMP_GRADE + .02:
                problems.append(f'{e.way} {ways[e.way]["tags"].get("name") if e.way > 0 else ""} {e.a}→{e.b} grade {grade:.2f}')
    for n in changed:
        x, _, z = xyz[n]
        xyz[n] = (x, round(height[n] * 100), z)
    print(f'{len(moved)} street samples moved into trenches or humps')
    return dict(chains=len(found)), changed, problems


def beside(bounds: dict, pick, movable, xyz: dict, adjacent: dict, limit) -> None:
    def heading(n):
        if len(adjacent[n]) != 2:
            return None
        (x, _, z), (u, _, w) = (xyz[m] for m in adjacent[n])
        length = math.hypot(u - x, w - z)
        return ((u - x) / length, (w - z) / length) if length else None
    grid = defaultdict(list)
    for n in adjacent:
        if movable(n) and heading(n):
            grid[xyz[n][0] // 1000, xyz[n][2] // 1000].append(n)
    for n, value in list(bounds.items()):
        x, _, z = xyz[n]
        own = heading(n)
        if not own:
            continue
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                for m in grid[x // 1000 + i, z // 1000 + j]:
                    other = heading(m)
                    if m != n and abs(own[0] * other[0] + own[1] * other[1]) > .8 and math.dist(xyz[m][::2], (x, z)) < BESIDE_M * 100:
                        bounds[m] = pick(bounds.get(m, limit(m, value)), limit(m, value))
