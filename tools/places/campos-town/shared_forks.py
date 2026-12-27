"""Forks whose arms leave the junction almost side by side and share one pavement for tens of metres."""
from itertools import combinations
from math import cos, dist, pi, sin

from network import Edge
from street_net import TWO_WAY, XYZ, Net, along, lay, nearest, relax, stations_of, turn_at

FORK_M, OPEN_ANGLE, SETTLE_M = 30., 52., 16.
NOSE_M, NOSE_SLOPE = 24., .05


def _shared(net: Net, main, side) -> int:
    """Index of the first node of `side` whose pavement stands clear of `main`, 0 when it never does."""
    line = [net.at(n) for n in main]
    for k, n in enumerate(side[1:], 1):
        if nearest(net.at(n), line)[0] >= 2 * TWO_WAY:
            return k
    return 0


def unzip(net: Net, keep: set[int]) -> int:
    """Where two arms leave a junction almost side by side, one street runs on alone until the other can part cleanly."""
    done, skip, nodes = 0, set(), list(net.links)
    while True:
        found = []
        for node in nodes:
            links = net.links.get(node, [])
            if len(links) < 3 or node in keep:
                continue
            arms = [(e, net.arm(node, e)[0]) for e in links if not e.one_way and not net.ring(e)]
            for i, (e, main) in enumerate(arms):
                for j, (o, side) in enumerate(arms):
                    if i == j or (node, e.way, o.way) in skip or main[-1] == node or side[-1] == node:
                        continue
                    k = _shared(net, main, side)
                    if not k:
                        continue
                    shared = stations_of([net.at(n) for n in side[:k + 1]])[-1]
                    if shared >= FORK_M:
                        found.append((shared, node, (e, main), (o, side), k))
        if not found:
            return done
        used: set[int] = set()
        nodes = sorted({f[1] for f in found})
        for shared, node, one, two, k in sorted(found, key=lambda f: -f[0]):
            if used & {*one[1], *two[1]}:
                continue
            used |= {*one[1], *two[1]}
            (e, main), (o, side), k = _choose(net, node, one, two, k)
            x, z = net.at(node)
            nodes += [n for n in (main[-1], side[-1], max(net.xyz) + 1) if n not in nodes]
            back = _shared(net, side, main)
            if _part(net, node, main, side, o, k) or back and _part(net, node, side, main, e, back):
                done += 1
            else:
                skip |= {(node, e.way, o.way), (node, o.way, e.way)}
                print('  kept', end='')
            print(f'  fork {x:.1f} {z:.1f} shared {shared:.0f} m')


def _choose(net: Net, node: int, one, two, k):
    """The street that goes on straightest through the node stays whole."""
    others = [e for e in net.links[node] if e is not one[0] and e is not two[0]]
    def bend(first: Edge) -> float:
        x, z = net.at(node)
        far = net.at(net.arm(node, first, 25)[0][-1])
        return min(abs(turn_at(net.at(net.arm(node, e, 25)[0][-1]), (x, z), far)) for e in others)
    if bend(one[0]) <= bend(two[0]) + 4:
        return one, two, k
    other = _shared(net, two[1], one[1])
    return (two, one, other) if other else (one, two, k)


def _part(net: Net, node: int, main: list[int], side: list[int], first: Edge, k: int) -> bool:
    line = [net.at(n) for n in main]
    stations = stations_of(line)
    lane = [net.at(n) for n in side]
    reach = stations_of(lane)
    # Join where the curve can leave at an open angle and settle onto the side street past the shared stretch.
    land = next((i for i in range(k, len(side)) if reach[i] >= reach[k] + SETTLE_M), None)
    if land is None or land >= len(side) - 1 and len(net.links[side[-1]]) > 2 and reach[-1] - reach[k] < SETTLE_M:
        return False
    gap, at, turned = nearest(lane[land], line)
    want = at - gap / 1.15
    hub = min(range(1, len(main) - 1), key=lambda i: abs(stations[i] - want), default=0)
    if not hub or stations[hub] < 6 or stations[-1] - stations[hub] < 18:
        return False
    _, _, tx, tz = along(line, stations[hub])
    turn = OPEN_ANGLE * pi / 180 * (1 if turned > 0 else -1)
    start = tx * cos(turn) - tz * sin(turn), tx * sin(turn) + tz * cos(turn)
    _, _, ex, ez = along(lane, min(reach[-1] - .01, reach[land] + 4))
    run = net.arm(node, first)[1][:land]
    forward = first.a == node
    # The junction keeps its survey id at the new spot, and the sample there takes over the old one.
    a, b = main[hub], node
    net.xyz[a], net.xyz[b] = net.xyz[b], net.xyz[a]
    net.replace(run, [])
    net.rename({a: b, b: a})
    if len(net.links[a]) > 2:
        # Other streets still meet at the old spot: it needs a survey id of its own.
        fresh = max(net.xyz) + 1
        net.xyz[fresh] = net.xyz[a]
        net.rename({a: fresh})
        a = fresh
    lay(net, b, side[land], start, (ex, ez), first, forward)
    relax(net, a, 26)
    return True


def level_noses(net: Net, before: dict[int, XYZ]) -> int:
    """The arms of a moved fork stay close in height until the kerbs between them stand apart, so the island nose has ground to rest on."""
    done = 0
    for hub in [n for n, links in net.links.items() if len(links) > 2 and before.get(n) != net.xyz[n]]:
        arms = [[n for n in net.arm(hub, e, 45)[0][1:] if len(net.links[n]) == 2] for e in net.links[hub]]
        pairs = [(p, q, NOSE_SLOPE * gap) for one, two in combinations(arms, 2) for p in one for q in two
                 if p != q and (gap := dist(net.at(p), net.at(q))) < NOSE_M]
        level = {n: net.y(n) for p, q, _ in pairs for n in (p, q)}
        for _ in range(60):
            for p, q, limit in pairs:
                over = abs(level[p] - level[q]) - limit
                if over > 0:
                    share = .5 * over * (1 if level[p] > level[q] else -1)
                    level[p] -= share
                    level[q] += share
        moved = [n for n, y in level.items() if abs(y - net.y(n)) > .02]
        for n in moved:
            x, z = net.at(n)
            net.put(n, x, level[n], z)
        done += bool(moved)
    return done
