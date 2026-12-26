import heapq
import math
from collections import defaultdict
from functools import cache

import numpy as np

from network import PORTAL, Edge
from deck_profile import ease_grades, smooth_decks
from level_spacing import half_width
from shared_surface import shared_surface
from osm_tags import layer

CLEAR_OVER_M, CLEAR_UNDER_M, RAMP_GRADE, RAMP_REACH_M = 6.5, 7., .10, 150.
BESIDE_M = 14.
# Soil and roof a mapped tunnel keeps over its road wherever the ramps to its portals allow.
COVER_M = 6.
# Clearance holds across the whole width of the other road, at most this far along a skewed crossing.
FOOTPRINT_M, FOOTPRINT_MAX_M = 2., 40.
ROUNDS, PASSES, SLACK_M = 8, 4, .05
HOLD_M, SETTLE = .15, 800
JOIN_M, FORK_M, PARALLEL_COS, LEVEL_FORK_M = 100., 300., .94, 2.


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


def side_of_ground(edges: list[Edge], ways: dict, level: dict, free: set[int], xyz: dict, ground) -> tuple[dict, dict]:
    """Floors for decks and ceilings for tunnels from the ground itself: a deck never dips under it, a tunnel keeps its cover."""
    nodes = sorted({n for e in edges if level[e.way] for n in (e.a, e.b) if n in free})
    x, z = (np.array([xyz[n][k] for n in nodes]) / 100 for k in (0, 2))
    surface = dict(zip(nodes, ground(None, x, z).tolist()))
    low, high = {}, {}
    for e in edges:
        for n in (e.a, e.b):
            if n not in surface or not level[e.way]:
                continue
            if level[e.way] > 0:
                low[n] = surface[n]
            else:
                cover = COVER_M if ways[e.way]['tags'].get('tunnel', 'no') != 'no' else 0.
                high[n] = min(high.get(n, math.inf), surface[n] - cover)
    return low, high


def open_ramps(structure: set[int], graded: set[int], adjacent: dict, run) -> set[int]:
    """Nodes the solver may move: every structure sample and its approaches, mapped as ordinary road, up to the last junction."""
    free = structure - graded - {PORTAL}
    abutments = structure - free
    for end in sorted(abutments):
        prev = next((n for n in adjacent[end] if n in free), None)
        node, length = end, 0.
        while prev is not None and len(adjacent[node]) == 2 and node != PORTAL and length < RAMP_REACH_M:
            nxt = next(n for n in adjacent[node] if n != prev)
            free.add(node)
            # A stretch between two structures is all ramp: one node left behind pinned the tunnel to the street above it.
            if nxt in free or nxt in abutments:
                break
            length += run(node, nxt)
            prev, node = node, nxt
    return free


def structures(edges: list[Edge], ways: dict, xyz: dict, ground) -> tuple[dict, set[int], list[str]]:
    """Grade-separate bridges and tunnels.

    Each structure and its ramps settle between the streets they start from, above or below everything they cross. Where
    the ramps have no room, the street on the other side moves into a trench or onto a hump, and the structures settle again."""
    level = {e.way: layer(ways[e.way]['tags']) if e.way > 0 else 0 for e in edges}
    adjacent = defaultdict(set)
    graded = set()
    for e in edges:
        adjacent[e.a].add(e.b)
        adjacent[e.b].add(e.a)
        if not level[e.way]:
            graded.update((e.a, e.b))
    run = cache(lambda a, b: math.dist(xyz[a][::2], xyz[b][::2]) / 100)
    free = open_ramps({n for e in edges if level[e.way] for n in (e.a, e.b)}, graded, adjacent, run)
    height = {n: xyz[n][1] / 100 for n in adjacent}
    natural = dict(height)
    hosts = shared_surface(edges, ways, xyz, free)
    gone: set[tuple[int, int]] = set()

    def follow(limit=lambda n, h, tied: h) -> set[int]:
        """Keep each ramp at the height of the road it leaves until its own crossings need it to go; returns the other ramps."""
        held = set()
        for step, (a, b, k, behind) in hosts.items():
            n, h = step[1], height[a] * (1 - k) + height[b] * k
            if step in gone or behind in gone or abs(limit(n, h, a in free and b in free) - h) > HOLD_M:
                gone.add(step)
            elif n not in held:
                height[n] = h
                held.add(n)
        return free - held

    def let_go() -> set[int]:
        """Free the last samples held at the two ends of a ramp too short to join their heights; returns the other ramps."""
        while True:
            loose = follow()
            ends = {m: height[m] for n in loose for m in adjacent[n] if m not in loose}
            above, below = (cone(ends, side, free.__contains__, adjacent, run) for side in (-1, 1))
            last = hosts.keys() - gone - {hosts[step][3] for step in hosts.keys() - gone}
            clash = {(hub, n) for hub, n in last if not below.get(n, -math.inf) - HOLD_M < height[n] < above.get(n, math.inf) + HOLD_M}
            if not clash:
                return loose
            gone.update(clash)
    settle(let_go(), adjacent, height, run)
    follow()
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
    tags = lambda e: ways[e.way]['tags'] if e.way in ways else {}
    half = cache(lambda e: half_width(tags(e), tags(e).get('oneway') == 'yes'))
    # Two roads that join a few metres on cannot clear each other: that crossing is a fork drawn over itself, and an
    # overlap is the next stretch of the same road. Asking for the clearance anyway lifted or sank both by 7 m on every
    # pass (Consolação ended 16 m up). Two structures leaving one fork side by side only differ in where OSM changes the tag.
    linked = cache(lambda e, limit: distances({e.a, e.b}, adjacent, run, limit))

    def apart(c) -> bool:
        top, _, bottom, _ = c
        beside_fork = level[top.way] * level[bottom.way] > 0 and abs(cosine(top, bottom, xyz)) > PARALLEL_COS
        return not {bottom.a, bottom.b} & linked(top, FORK_M if beside_fork else JOIN_M).keys()
    crossed = sorted(crossings(edges, lvl, xyz))
    found = [c for c in crossed if apart(c)]
    # Only mapped bridges and tunnels: an approach on plain road would rise beside the street it shares pavement with.
    lapped = set(filter(apart, overlaps(edges, lambda e: level[e.way], xyz, lambda e: half(e) * 100)))
    spots = [(c, footprint(c[0], c[1], half(c[2]), c[2], adjacent, xyz, run), footprint(c[2], c[3], half(c[0]), c[0], adjacent, xyz, run))
             for c in found]
    spots += [(c, {c[0].a, c[0].b}, {c[2].a, c[2].b}) for c in sorted(lapped - set(found))]
    at = lambda e, k: height[e.a] + k * (height[e.b] - height[e.a])
    clearance = lambda c: CLEAR_UNDER_M if lvl(c[2]) < 0 else CLEAR_OVER_M
    missing = lambda c: clearance(c) - at(c[0], c[1]) + at(c[2], c[3])
    sign = {n: 1 if level[e.way] > 0 else -1 for e in edges if level[e.way] for n in (e.a, e.b)}
    low, high = side_of_ground(edges, ways, level, free, xyz, ground)
    street = lambda n: n in graded and n not in free and n != PORTAL
    roads = lambda n: n in free or street(n)
    raised, sunk = {}, {}
    to_structure = distances(free, adjacent, run, 300.)
    # A carriageway never sinks or rises alone: the street beside it follows, or their kerbs clash.
    # Within ramp reach of a structure, only as deep as the ramp grade lets the road get back to it.
    room = lambda n: RAMP_GRADE * .4 * max(0., to_structure.get(n, math.inf) - 20)
    seen = 0
    for _ in range(PASSES):
        leaving = let_go()
        if len(gone) > seen:
            seen = len(gone)
            height.update({n: natural[n] for n in leaving})
            settle(leaving, adjacent, height, run)
        anchors = {m: height[m] for n in free for m in adjacent[n] if m not in free}
        reach = lambda ends: (cone(ends, -1, free.__contains__, adjacent, run), cone(ends, 1, free.__contains__, adjacent, run))
        reach_up, reach_down = near_up, near_down = reach(anchors)
        for _ in range(ROUNDS):
            floor, ceiling = cone(low, 1, free.__contains__, adjacent, run), cone(high, -1, free.__contains__, adjacent, run)

            # Nothing overhead splits two ramps that share one pavement: only one of them may have the length to sink that
            # deep. The street above gives way to both instead.
            def bounds(n: int, h: float, paired: bool = False) -> float:
                top = min(floor.get(n, -math.inf), reach_up.get(n, math.inf))
                bottom = max(math.inf if paired else ceiling.get(n, math.inf), reach_down.get(n, -math.inf))
                h = min(max(h, reach_down.get(n, -math.inf)), reach_up.get(n, math.inf))
                return min(max(h, top), bottom)

            def joined(n: int, h: float) -> float:
                return min(max(bounds(n, h), near_down.get(n, -math.inf)), near_up.get(n, math.inf))
            for n in free:
                height[n] = bounds(n, height[n])
            loose = follow(bounds)
            pairs = {n for (hub, n), (a, b, *_) in hosts.items() if n not in loose and a in free and b in free}
            if pairs:
                near_up, near_down = reach(anchors | {n: height[n] for n in pairs})
                for n in loose:
                    height[n] = joined(n, height[n])
            for c, over, under in spots:
                short = missing(c)
                if short <= SLACK_M:
                    continue
                up = [n for n in over & free if reach_up.get(n, math.inf) > height[n] + SLACK_M]
                # A ramp on plain road below a bridge dips only once the bridge has no ramp left to climb.
                sinks = lvl(c[2]) < 0 or not up and not level[c[2].way]
                down = [n for n in under & free if reach_down.get(n, -math.inf) < height[n] - SLACK_M] if sinks else []
                # Each side takes half; asking both for the whole clearance opened 14 m between a bridge and a tunnel.
                share = short / 2 if up and down else short
                for n in up:
                    low[n] = max(low.get(n, -math.inf), at(c[0], c[1]) + share)
                for n in down:
                    high[n] = min(high.get(n, math.inf), at(c[2], c[3]) - share)
        smooth_decks(follow(bounds), adjacent, height, run, sign, joined)
        follow(bounds)
        tight = [(c, over, under) for c, over, under in spots if missing(c) > SLACK_M]
        for c, over, under in tight:
            if c not in found:
                continue
            if lvl(c[0]) > 0 or not lvl(c[2]):
                for n in under - {PORTAL}:
                    sunk[n] = min(sunk.get(n, math.inf), at(c[0], c[1]) - clearance(c))
            else:
                for n in over - {PORTAL}:
                    raised[n] = max(raised.get(n, -math.inf), at(c[2], c[3]) + clearance(c))
        down, up = ({n: v for n, v in side.items() if street(n)} for side in (sunk, raised))
        beside(down, min, street, xyz, adjacent, lambda m, v: max(v, natural[m] - room(m)))
        beside(up, max, street, xyz, adjacent, lambda m, v: min(v, natural[m] + room(m)))
        # Where a ramp itself has no room left, the street it starts from gives way.
        down, up = cone(sunk | down, -1, roads, adjacent, run), cone(raised | up, 1, roads, adjacent, run)
        for n in filter(street, down.keys() | up.keys()):
            height[n] = min(max(natural[n], up.get(n, -math.inf)), down.get(n, math.inf))
        if not tight:
            break
    moved = {n for n in filter(street, down.keys() | up.keys()) if abs(height[n] - natural[n]) > .01}
    changed = free | moved
    # A fork drawn over itself is one pavement: its arms meet at one height.
    for c in crossed:
        gap = at(c[0], c[1]) - at(c[2], c[3])
        if c not in found and abs(gap) < LEVEL_FORK_M:
            for e, side in ((c[0], -.5), (c[2], .5)):
                for n in {e.a, e.b} - {PORTAL}:
                    height[n] += side * gap
                    changed.add(n)
    changed |= ease_grades(changed, adjacent, height, run, {PORTAL})
    problems = []
    for e in edges:
        if e.a in changed or e.b in changed:
            grade = abs(height[e.a] - height[e.b]) / max(run(e.a, e.b), 1e-6)
            if grade > RAMP_GRADE + .02:
                problems.append(f'{e.way} {tags(e).get("name", "")} {e.a}→{e.b} grade {grade:.2f}')
    for n in changed:
        x, _, z = xyz[n]
        xyz[n] = (x, round(height[n] * 100), z)
    print(f'{len(moved)} street samples moved into trenches or humps, {sum(missing(c) > 1 for c in found)} crossings left over a metre short')
    return dict(chains=len(found)), changed, problems


def settle(nodes: set[int], adjacent: dict, height: dict, run) -> None:
    """Harmonic interpolation between the streets at both ends."""
    order = sorted(nodes)
    links = [(i, m, 1 / max(run(n, m), .5)) for i, n in enumerate(order) for m in adjacent[n]]
    index = {n: i for i, n in enumerate(order)}
    rest = sorted({m for _, m, _ in links} - nodes)
    index.update({m: len(order) + i for i, m in enumerate(rest)})
    h = np.array([height[n] for n in order + rest])
    at, to, weight = np.array([i for i, _, _ in links]), np.array([index[m] for _, m, _ in links]), np.array([w for *_, w in links])
    total = np.bincount(at, weight)
    for _ in range(SETTLE):
        h[:len(order)] = np.bincount(at, weight * h[to]) / total
    height.update(zip(order, h.tolist()))


def cone(bounds: dict, sign: int, movable, adjacent: dict, run) -> dict:
    """Carry each bound along the movable road, easing off at the ramp grade."""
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


def distances(sources, adjacent: dict, run, limit: float, start: dict | None = None) -> dict[int, float]:
    best = dict(start) if start else {n: 0. for n in sources}
    queue = [(d, n) for n, d in best.items()]
    heapq.heapify(queue)
    while queue:
        d, n = heapq.heappop(queue)
        if d > best[n]:
            continue
        for m in adjacent[n]:
            far = d + run(n, m)
            if far < min(limit, best.get(m, math.inf)):
                best[m] = far
                heapq.heappush(queue, (far, m))
    return best


def cosine(e: Edge, f: Edge, xyz: dict) -> float:
    (x, z), (u, w) = ((xyz[g.b][0] - xyz[g.a][0], xyz[g.b][2] - xyz[g.a][2]) for g in (e, f))
    return (x * u + z * w) / max(math.hypot(x, z) * math.hypot(u, w), 1e-9)


def footprint(e: Edge, k: float, half: float, other: Edge, adjacent: dict, xyz: dict, run) -> set[int]:
    """Samples of `e`'s road under or over the full width of the other road, plus the two ends of the crossing sample."""
    sine = math.sqrt(max(0., 1 - cosine(e, other, xyz) ** 2))
    reach = min((half + FOOTPRINT_M) / max(sine, .1), FOOTPRINT_MAX_M)
    length = run(e.a, e.b)
    return set(distances((), adjacent, run, reach, {e.a: k * length, e.b: (1 - k) * length}))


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
