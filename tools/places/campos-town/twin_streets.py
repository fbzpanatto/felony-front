"""Streets drawn twice, twin streets too close for a median between them, and rings too small for an island."""
from collections import defaultdict
from math import dist, hypot

from street_net import Net, fade, nearest, relax

MEDIAN_M, NEAR_FORK_M, EASE_M, PUSH_M = 2.5, 45., 34., 3.4
SMALL_RING_M, RING_M, CELL = 9., 10.8, 24
# town-avenues.ts draws these ways this wide. The streets beside them step aside alone.
AVENUES, AVENUE_M = {229002365, 229002381, 266394049, 266695406, 268467815, 30403611, 519773166, 763738179, 1125486177}, 12.18
PROSPERO, PROSPERO_TWIN, PROSPERO_END, PROSPERO_NEXT = 234057827, 976570067, 2423624405, 2720146396
DEODORO_TWIN, DEODORO_START, DEODORO_END = 902898380, 902893105, 8386017644
# Reviewed junctions only: the two ends and the way of a link that repeats a turn the crossing already offers.
SPARE_LINKS = (
    (8383238127, 335534248, 902582473),      # Ernesto Diedericksen
    (335537191, 335537205, 229002377),       # Neme Salloon Najar
    (7809707569, 14444237326, 1024403832),   # Ilse Kolierists
    (7912239964, 7912239963, 266581085),     # Sebastião Oliveira Damas
    (7912239963, 7912239965, 266581085),
    (7912239963, 7908166398, 847907720),
    (7742356585, 7742356588, 829500625),     # Antônio Silva
    (336202073, 7809454651, 266956087),      # Pedro Paulo
    (7809454653, 7809454651, 836744871),
    (7809454651, 336202069, 1125486179),
    (336202071, 7809454656, 266956085),
    (2734934136, 2734934140, 268134086),     # Helvécia
    (8778580698, 8778580696, 948382517),     # Diogo de Carvalho
    (8386509510, 951525091, 972965444),
    (9037620367, 2376435173, 229002384),     # Agripino de Moraes
)
# Agripino de Moraes meets the avenue on this link alone, so it carries both directions.
AGRIPINO_LINK = 976636556
# Júlio Ribeiro ran into the wide stretch of the avenue beside it: its bend, the way aside and how far that eases out.
JULIO_BEND, JULIO_ASIDE, JULIO_EASE_M = 2376447867, (3.8, 9.9), 45.


def _prune(net: Net, ends: set[int]) -> None:
    for end in ends:
        while len(net.links[end]) == 1:
            edge = net.links[end][0]
            end = edge.b if edge.a == end else edge.a
            net.replace([edge], [])


def cut_links(net: Net) -> int:
    cut, ends = [], set()
    for start, end, way in SPARE_LINKS:
        runs = [run for path, run in (net.arm(start, e) for e in net.links[start]) if path[-1] == end and any(e.way == way for e in run)]
        if len(runs) != 1:
            raise ValueError(f'Recheck the link from {start} to {end}')
        cut += runs[0]
        ends |= {start, end}
    net.replace(cut, [])
    for n in sorted(ends & set(net.links)):
        relax(net, n, 26)
    return len(SPARE_LINKS)


def retire(net: Net) -> None:
    """Reviewed places where one street was surveyed twice."""
    for way in (PROSPERO, PROSPERO_TWIN, DEODORO_TWIN, DEODORO_START):
        if way not in net.roads:
            raise ValueError(f'Recheck twin street {way}')
    # The lane pair becomes one two-way street that meets the block beyond it at a single crossing.
    net.roads[PROSPERO].update(oneWay=False, lanes=2)
    old = [e for e in net.edges if e.way in (PROSPERO, PROSPERO_TWIN)]
    new = [e._replace(one_way=False, a=PROSPERO_NEXT if e.a == PROSPERO_END else e.a, b=PROSPERO_NEXT if e.b == PROSPERO_END else e.b)
           for e in old if e.way == PROSPERO]
    net.replace(old, new)
    path, _ = net.arm(PROSPERO_NEXT, next(e for e in net.links[PROSPERO_NEXT] if e.way == PROSPERO), 40)
    dx, dz = (b - a for a, b in zip(net.at(PROSPERO_END), net.at(PROSPERO_NEXT)))
    _move(net, {n: (dx * fade(k / 4), dz * fade(k / 4)) for k, n in enumerate(path) if 0 < k < 4})
    net.roads[AGRIPINO_LINK].update(oneWay=False, lanes=2)
    old = [e for e in net.edges if e.way == AGRIPINO_LINK]
    net.replace(old, [e._replace(one_way=False) for e in old])
    _move(net, _spread_out(net, {JULIO_BEND: JULIO_ASIDE}, JULIO_EASE_M))
    twin = [e for e in net.edges if e.way == DEODORO_TWIN]
    ends = {n for e in twin for n in (e.a, e.b)}
    net.replace(twin, [])
    spot = net.at(DEODORO_END)
    hub = min((n for n, links in net.links.items() if len(links) > 2), key=lambda n: dist(net.at(n), spot))
    if dist(net.at(hub), spot) > 26:
        raise ValueError('Recheck the Deodoro crossing')
    net.replace([], [twin[0]._replace(a=hub, b=DEODORO_END)])
    _prune(net, {n for n in ends if len(net.links[n]) == 1})


def rings(net: Net) -> int:
    """A roundabout keeps room for a kerbed island inside its lane."""
    done, lanes = 0, defaultdict(list)
    for e in net.edges:
        if net.ring(e):
            lanes[e.a].append(e.b)
    while lanes:
        nodes, n = set(), next(iter(lanes))
        while n in lanes and len(lanes[n]) == 1:
            nodes.add(n)
            n, = lanes.pop(n)
        if n not in nodes:
            raise ValueError(f'Open roundabout at {net.at(n)}')
        spots = [net.at(n) for n in nodes]
        x, z = (sum(axis) / len(spots) for axis in zip(*spots))
        radius = sum(dist((x, z), p) for p in spots) / len(spots)
        if radius >= SMALL_RING_M or max(abs(dist((x, z), p) - radius) for p in spots) > 2:
            continue
        shift = {n: ((net.at(n)[0] - x) * (RING_M / radius - 1), (net.at(n)[1] - z) * (RING_M / radius - 1)) for n in nodes}
        _move(net, _spread_out(net, shift, 22., nodes))
        print(f'  ring {x:.1f} {z:.1f} {radius:.1f} m')
        done += 1
    return done


def _spread_out(net: Net, source: dict[int, tuple[float, float]], reach: float, fixed=()) -> dict[int, tuple[float, float]]:
    """A shift eases along every street that leaves the shifted nodes."""
    total: dict[int, list[float]] = defaultdict(lambda: [0., 0., 0., 0.])
    for start, (dx, dz) in source.items():
        seen, queue = {start: 0.}, [start]
        while queue:
            n = queue.pop()
            for e in net.links[n]:
                m = e.b if e.a == n else e.a
                s = seen[n] + dist(net.at(n), net.at(m))
                if s < reach and s < seen.get(m, 1e9):
                    seen[m] = s
                    queue.append(m)
        for n, s in seen.items():
            f, t = fade(s / reach), total[n]
            t[0] += dx * f
            t[1] += dz * f
            t[2] += f
            t[3] = max(t[3], f)
    return {n: source[n] if n in fixed else (t[0] / t[2] * t[3], t[1] / t[2] * t[3]) for n, t in total.items() if t[2] > 1e-6}


def _move(net: Net, shift: dict[int, tuple[float, float]]) -> None:
    for n, (dx, dz) in shift.items():
        x, z = net.at(n)
        net.put(n, x + dx, net.y(n), z + dz)


def _near(net: Net, start: int, reach: float) -> set[int]:
    seen, queue = {start: 0.}, [start]
    while queue:
        n = queue.pop()
        for e in net.links[n]:
            m = e.b if e.a == n else e.a
            s = seen[n] + dist(net.at(n), net.at(m))
            if s < reach and s < seen.get(m, 1e9):
                seen[m] = s
                queue.append(m)
    return set(seen)


def _squeezed(net: Net) -> dict[int, tuple[float, float]]:
    """How far each sample must step aside to leave a median between two streets that run side by side."""
    grid = defaultdict(list)
    for e in net.edges:
        (x, z), (u, w) = net.at(e.a), net.at(e.b)
        grid[int((x + u) / 2 // CELL), int((z + w) / 2 // CELL)].append(e)
    shift = {}
    for n, links in net.links.items():
        if any(net.ring(e) or e.way in AVENUES for e in links):
            continue
        (x, z), near = net.at(n), None
        for own in links:
            p, q = net.at(own.a), net.at(own.b)
            length = dist(p, q)
            for i in (-1, 0, 1):
                for j in (-1, 0, 1):
                    for e in grid[int(x // CELL) + i, int(z // CELL) + j]:
                        if n in (e.a, e.b) or own.one_way or e.one_way:
                            continue
                        a, b = net.at(e.a), net.at(e.b)
                        other = dist(a, b)
                        avenue = e.way in AVENUES
                        gap = nearest((x, z), (a, b))[0] - net.half(own) - (AVENUE_M if avenue else net.half(e))
                        if gap >= MEDIAN_M - .05 or gap < -5 or abs(net.y(n) - net.y(e.a)) > 1.5:
                            continue
                        if abs((q[0] - p[0]) * (b[0] - a[0]) + (q[1] - p[1]) * (b[1] - a[1])) < .93 * length * other:
                            continue
                        near = near or _near(net, n, NEAR_FORK_M)
                        if e.a in near or e.b in near:
                            continue
                        t = max(0., min(1., ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / other ** 2))
                        dx, dz = x - a[0] - t * (b[0] - a[0]), z - a[1] - t * (b[1] - a[1])
                        away, step = hypot(dx, dz), min(PUSH_M, (MEDIAN_M - gap) / (1 if avenue else 2))
                        if n not in shift or step > hypot(*shift[n]):
                            shift[n] = dx / away * step, dz / away * step
    return shift


def spread(net: Net) -> int:
    first = 0
    for _ in range(6):
        shift = _squeezed(net)
        if not shift:
            break
        first = first or len(shift)
        _move(net, _spread_out(net, shift, EASE_M))
    return first
