"""Cleans what the survey leaves behind once every street has its game width: triangles that only hold a crumb of kerb,
streets that turn back against themselves and stubs that lead to nothing but their own loop."""
from math import dist

from network import JOIN, PORTAL, Edge
from shared_forks import level_noses, unzip
from validate import DISTRICTS
from street_net import TWO_WAY, XYZ, Net, Roads, along, ease_grades, fade, lay, nearest, open_bends, relax, resample, round_crests, soften, stations_of
from twin_streets import cut_links, retire, rings, spread

ISLET_M2, SIDE_M = 100., 45.
BEND_M, STUB_M = 27., 60.
# Moved, this fork turns too tightly for the bus line to Alameda.
BUS_FORK = 2376435065


def _island(net: Net, poly, ring: list[Edge]) -> float:
    xs, zs = [p[0] for p in poly], [p[1] for p in poly]
    segments = [(net.at(e.a), net.at(e.b), net.half(e)) for e in ring]
    area, x = 0., min(xs) + .5
    while x < max(xs):
        z = min(zs) + .5
        while z < max(zs):
            odd = False
            for (a, b), (c, d) in zip(poly, poly[1:] + poly[:1]):
                if (b > z) != (d > z) and x < a + (c - a) * (z - b) / (d - b):
                    odd = not odd
            if odd and all(nearest((x, z), (a, b))[0] > r for a, b, r in segments):
                area += 1
            z += 1
        x += 1
    return area


def _triangles(net: Net):
    for node in sorted(n for n, links in net.links.items() if len(links) > 2):
        for first in net.links[node]:
            path, run = net.arm(node, first, SIDE_M)
            if len(net.links[path[-1]]) < 3 or path[-1] == node:
                continue
            for second in net.links[path[-1]]:
                if second in run:
                    continue
                path2, run2 = net.arm(path[-1], second, SIDE_M)
                if len(net.links[path2[-1]]) < 3 or path2[-1] in (node, path[-1]):
                    continue
                for third in net.links[path2[-1]]:
                    if third in run2:
                        continue
                    path3, run3 = net.arm(path2[-1], third, SIDE_M)
                    if path3[-1] == node and node < min(path[-1], path2[-1]):
                        yield (path, run), (path2, run2), (path3, run3)


def collapse(net: Net, keep: set[int]) -> int:
    """A junction mapped as a triangle around next to nothing becomes one junction."""
    done = 0
    while found := _leftovers(net, keep):
        used: set[int] = set()
        for island, corners, ring in sorted(found, key=lambda f: (f[0], f[1])):
            around = {n for c in corners for e in net.links[c] for n in net.arm(c, e, 90)[0]}
            if around & used:
                continue
            used |= around
            _merge(net, island, corners, ring)
            done += 1
    return done


def _leftovers(net: Net, keep: set[int]) -> list[tuple[float, list[int], list[Edge]]]:
    found = []
    for sides in _triangles(net):
        ring = [e for _, run in sides for e in run]
        corners = [path[0] for path, _ in sides]
        if set(corners) & keep or any(net.ring(e) or e.one_way or net.road(e).get('bridge') for e in ring):
            continue
        if any(net.ring(e) for n in corners for e in net.links[n]):
            continue
        island = _island(net, [net.at(n) for path, _ in sides for n in path[:-1]], ring)
        if island <= ISLET_M2:
            found.append((island, corners, ring))
    return found


def _merge(net: Net, island: float, corners: list[int], ring: list[Edge]) -> None:
    hub = max(corners)
    spots = {n: (*net.at(n), net.y(n)) for n in corners}
    x, z, y = (sum(p[k] for p in spots.values()) / 3 for k in range(3))
    arms = [(n, e) for n in corners for e in net.links[n] if e not in ring]
    print(f'  collapse {x:.1f} {z:.1f} island {island:.0f} m2, {len(arms)} arms')
    net.replace(ring, [])
    paths = [(n, net.arm(n, e, 90)[0]) for n, e in arms]
    net.put(hub, x, y, z)
    for corner, path in paths:
        stations, lift = stations_of([spots[corner][:2]] + [net.at(n) for n in path[1:]]), y - spots[corner][2]
        # The arm turns towards the hub over the length of a long car, and its height eases over a longer stretch.
        settle, level = min(stations[-1] * .7, 26.), min(stations[-1] * .9, 60.)
        shift = x - spots[corner][0], z - spots[corner][1]
        for n, s in zip(path[1:-1], stations[1:]):
            f, g = fade(s / settle), fade(s / level)
            a, b = net.at(n)
            net.put(n, a + shift[0] * f, net.y(n) + lift * g, b + shift[1] * f)
    net.rename({n: hub for n in corners if n != hub})


def turnbacks(net: Net) -> int:
    """A street that runs out and comes back against its own kerb takes one open bend where its two legs still stand apart."""
    done = 0
    for node in [n for n, links in net.links.items() if len(links) != 2]:
        for first in list(net.links[node]):
            path, run = net.arm(node, first)
            if node >= path[-1] or first not in net.links[node] or any(net.road(e).get('bridge') for e in run):
                continue
            spots = [net.at(n) for n in path]
            reach = stations_of(spots)
            pairs = [(reach[j] - reach[i], i, j) for i in range(len(path)) for j in range(i + 1, len(path))
                     if reach[j] - reach[i] > 45 and dist(spots[i], spots[j]) < 2 * TWO_WAY + 2]
            if not pairs:
                continue
            _, i, j = max(pairs)
            while i > 2 and j < len(path) - 3 and dist(spots[i], spots[j]) < BEND_M:
                i, j = i - 1, j + 1
            if abs(net.y(path[i]) - net.y(path[j])) > .1 * dist(spots[i], spots[j]):
                continue
            _, _, sx, sz = along(spots, max(0., reach[i] - 4))
            _, _, ex, ez = along(spots, min(reach[-1], reach[j] + 4))
            net.replace(run[i:j], [])
            lay(net, path[i], path[j], (sx, sz), (ex, ez), run[i], run[i].a == path[i])
            print(f'  turnback {spots[(i + j) // 2][0]:.1f} {spots[(i + j) // 2][1]:.1f} {reach[j] - reach[i]:.0f} m')
            done += 1
    return done


def stubs(net: Net) -> int:
    """A side street that only leads to its own tiny turning loop goes away."""
    done = 0
    for node in sorted(n for n, links in net.links.items() if len(links) == 3):
        for first in list(net.links[node]):
            loop, run = net.arm(node, first, 1e9)
            if loop[-1] != node or len(net.links[node]) != 3:
                continue
            stem = next(e for e in net.links[node] if e not in run)
            path, lead = net.arm(node, stem)
            length, round_trip = (stations_of([net.at(n) for n in line])[-1] for line in (path, loop))
            if length > STUB_M or round_trip > 2 * STUB_M or len(net.links[path[-1]]) != 3:
                continue
            if _island(net, [net.at(n) for n in loop[:-1]], run) > ISLET_M2:
                continue
            print(f'  stub {net.at(node)[0]:.1f} {net.at(node)[1]:.1f} lead {length:.0f} m')
            net.replace(run + lead, [])
            relax(net, path[-1], 26)
            done += 1
            break
    return done


def tidy(sampled: list[Edge], xyz: dict[int, XYZ], roads: Roads) -> list[Edge]:
    net = Net(sampled, xyz, roads)
    keep, before = {PORTAL, JOIN, BUS_FORK}, dict(xyz)
    print(f'{cut_links(net)} spare links, {stubs(net)} stubs, {turnbacks(net)} turnbacks, {collapse(net, keep)} leftover triangles, {unzip(net, keep)} shared forks')
    retire(net)
    print(f'{rings(net)} small rings, {spread(net)} samples pushed apart')
    soften(net, before)
    print(f'{open_bends(net, keep | set(DISTRICTS.values()))} bends opened')
    resample(net)
    print(f'{level_noses(net, before)} island noses levelled')
    ease_grades(net, before)
    round_crests(net)
    return net.edges
