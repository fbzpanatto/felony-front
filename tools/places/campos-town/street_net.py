"""Street graph after the survey, with the moves that keep a changed stretch drivable."""
from collections import defaultdict
from collections.abc import Iterable
from math import atan2, ceil, degrees, dist, hypot, pi, radians

from network import JOIN, PORTAL, Edge

XYZ = tuple[int, int, int]
Roads = dict[int, dict]
TWO_WAY, ONE_WAY = 6.24, 4.75
GRADE, SHARP, CREST = .115, 15., .05
# The axis radius that leaves the inner lane wide enough for a van to steer.
OPEN_TWO_WAY, OPEN_ONE_WAY, OPEN_REACH, OPEN_STEP = 10.4, 6., 50., 1.6


class Net:
    def __init__(self, sampled: list[Edge], xyz: dict[int, XYZ], roads: Roads):
        self.xyz, self.roads, self.fresh = xyz, roads, min(xyz) - 1
        self.links: dict[int, list[Edge]] = defaultdict(list)
        # Edges are held by identity, because the callers keep references to them while the graph changes.
        self.held: dict[int, Edge] = {}
        self.replace([], sampled)

    @property
    def edges(self) -> list[Edge]:
        return list(self.held.values())

    def replace(self, old: Iterable[Edge], new: Iterable[Edge]) -> None:
        for e in old:
            del self.held[id(e)]
            for n in {e.a, e.b}:
                self.links[n] = [o for o in self.links[n] if o is not e]
                if not self.links[n]:
                    del self.links[n]
        for e in new:
            self.held[id(e)] = e
            self.links[e.a].append(e)
            self.links[e.b].append(e)

    def at(self, n: int) -> tuple[float, float]:
        x, _, z = self.xyz[n]
        return x / 100, z / 100

    def y(self, n: int) -> float:
        return self.xyz[n][1] / 100

    def put(self, n: int, x: float, y: float, z: float) -> None:
        self.xyz[n] = round(x * 100), round(y * 100), round(z * 100)

    def rename(self, swap: dict[int, int]) -> None:
        old = {id(e): e for n in swap for e in self.links[n]}.values()
        self.replace(old, [e._replace(a=swap.get(e.a, e.a), b=swap.get(e.b, e.b)) for e in old])

    def road(self, e: Edge) -> dict:
        return self.roads[e.way]

    def half(self, e: Edge) -> float:
        return ONE_WAY if e.one_way else TWO_WAY

    def ring(self, e: Edge) -> bool:
        return self.road(e).get('junction') == 'roundabout'

    def arm(self, node: int, first: Edge, limit: float = 1e9) -> tuple[list[int], list[Edge]]:
        path, run, length = [node], [], 0.
        edge = first
        while True:
            other = edge.b if edge.a == path[-1] else edge.a
            length += dist(self.at(path[-1]), self.at(other))
            path.append(other)
            run.append(edge)
            if len(self.links[other]) != 2 or length > limit or other == node:
                return path, run
            edge = next(e for e in self.links[other] if e is not edge)


def nearest(p, line) -> tuple[float, float, float]:
    """Distance from p to a polyline, the station there and the side."""
    best, station = (1e9, 0., 0.), 0.
    for (x, z), (u, w) in zip(line, line[1:]):
        dx, dz = u - x, w - z
        length = hypot(dx, dz)
        if length < 1e-6:
            continue
        t = max(0., min(1., ((p[0] - x) * dx + (p[1] - z) * dz) / length ** 2))
        d = hypot(x + t * dx - p[0], z + t * dz - p[1])
        if d < best[0]:
            best = d, station + t * length, dx * (p[1] - z) - dz * (p[0] - x)
        station += length
    return best


def stations_of(line) -> list[float]:
    out = [0.]
    for a, b in zip(line, line[1:]):
        out.append(out[-1] + dist(a, b))
    return out


def along(line, s: float) -> tuple[float, float, float, float]:
    """Point and unit heading at a station."""
    for a, b in zip(line, line[1:]):
        length = dist(a, b)
        if s <= length or (a, b) == (line[-2], line[-1]):
            t = min(1., s / length) if length else 0.
            return a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / length, (b[1] - a[1]) / length
        s -= length
    raise ValueError('Station past the street')


def turn_at(a, b, c) -> float:
    u, v = atan2(b[1] - a[1], b[0] - a[0]), atan2(c[1] - b[1], c[0] - b[0])
    return degrees((v - u + pi) % (2 * pi) - pi)


def fade(t: float) -> float:
    t = min(1., max(0., t))
    return 1 - t * t * (3 - 2 * t)


def lay(net: Net, a: int, b: int, start, end, way: Edge, forward: bool) -> None:
    """A curve from node a to node b leaving along `start` and arriving along `end`, both unit headings."""
    (x, z), (u, w) = net.at(a), net.at(b)
    reach = dist((x, z), (u, w))
    count = max(3, round(reach / 4))
    path = [a]
    for k in range(1, count):
        t = k / count
        h0, h1 = t * (1 - t) ** 2 * reach * 1.15, -t * t * (1 - t) * reach * 1.15
        f = t * t * (3 - 2 * t)
        net.put(net.fresh, x + (u - x) * f + start[0] * h0 + end[0] * h1, net.y(a) + (net.y(b) - net.y(a)) * f,
                z + (w - z) * f + start[1] * h0 + end[1] * h1)
        path.append(net.fresh)
        net.fresh -= 1
    path.append(b)
    net.replace([], [way._replace(a=p, b=q) if forward else way._replace(a=q, b=p) for p, q in zip(path, path[1:])])


def relax(net: Net, node: int, reach: float) -> None:
    """Round the bend left at a node that stopped being a junction."""
    if len(net.links[node]) != 2:
        return
    left, right = (net.arm(node, e, reach)[0] for e in net.links[node])
    path = left[::-1] + right[1:]
    for _ in range(60):
        line = [net.at(n) for n in path]
        turns = [abs(turn_at(*line[k - 1:k + 2])) for k in range(1, len(line) - 1)]
        if not turns or max(turns) < 9:
            return
        for k in range(1, len(path) - 1):
            (x, z), (a, b), (c, d) = line[k], line[k - 1], line[k + 1]
            net.put(path[k], x / 2 + (a + c) / 4, net.y(path[k]), z / 2 + (b + d) / 4)


def radius_at(a, b, c) -> float:
    return (dist(a, b) + dist(b, c)) / 2 / max(1e-6, abs(radians(turn_at(a, b, c))))


def spread_even(line, count: int):
    total = stations_of(line)[-1]
    return [line[0], *(along(line, total * k / count)[:2] for k in range(1, count)), line[-1]]


def open_bends(net: Net, keep: set[int]) -> int:
    """A bend too tight for the inner lane becomes a rounder one between the same two legs."""
    done = 0
    for node in sorted(net.links):
        if len(net.links.get(node, ())) != 2:
            continue
        first, second = net.links[node]
        need = OPEN_ONE_WAY if first.one_way else OPEN_TWO_WAY
        p, q = (e.b if e.a == node else e.a for e in (first, second))
        if radius_at(net.at(p), net.at(node), net.at(q)) >= need:
            continue
        (left, before), (right, after) = net.arm(node, first, OPEN_REACH), net.arm(node, second, OPEN_REACH)
        path, run = left[::-1] + right[1:], before[::-1] + after
        if len(set(path)) < len(path) or keep & set(path[1:-1]) or any(net.ring(e) or net.road(e).get('bridge') for e in run):
            continue
        old = [net.at(n) for n in path]
        marks = stations_of(old)
        line = spread_even(old, max(4, round(marks[-1] / OPEN_STEP)))
        for turn in range(600):
            tight = [k for k in range(1, len(line) - 1) if radius_at(*line[k - 1:k + 2]) < need]
            if not tight:
                break
            for k in tight:
                (a, b), (x, z), (c, d) = line[k - 1:k + 2]
                line[k] = x * .6 + (a + c) * .2, z * .6 + (b + d) * .2
            if turn % 4 == 3:
                line = spread_even(line, max(4, round(stations_of(line)[-1] / OPEN_STEP)))
        new, total = stations_of(line), marks[-1]
        nodes, ways = [path[0]], []
        for k in range(1, len(line)):
            s = new[k] / new[-1] * total
            i = next(i for i in range(1, len(path)) if marks[i] >= s - 1e-6)
            t = (s - marks[i - 1]) / (marks[i] - marks[i - 1])
            ways.append((run[i - 1], run[i - 1].a == path[i - 1]))
            if k == len(line) - 1:
                nodes.append(path[-1])
                break
            net.put(net.fresh, *line[k][:1], net.y(path[i - 1]) + (net.y(path[i]) - net.y(path[i - 1])) * t, line[k][1])
            nodes.append(net.fresh)
            net.fresh -= 1
        net.replace(run, [e._replace(a=a, b=b) if forward else e._replace(a=b, b=a) for (e, forward), a, b in zip(ways, nodes, nodes[1:])])
        done += 1
    return done


def soften(net: Net, before: dict[int, XYZ]) -> None:
    """No bend sharper than a car can follow is left where something moved."""
    moved = {n for n in net.links if before.get(n) != net.xyz[n]}
    sharp = set(net.links)
    for _ in range(300):
        again = set()
        for n in sharp:
            if len(net.links[n]) != 2:
                continue
            p, q = (e.b if e.a == n else e.a for e in net.links[n])
            (a, b), (x, z), (c, d) = net.at(p), net.at(n), net.at(q)
            if abs(turn_at((a, b), (x, z), (c, d))) > (SHARP if n in moved else 19.5):
                net.put(n, x * .6 + (a + c) * .2, net.y(n), z * .6 + (b + d) * .2)
                again |= {p, n, q}
        if not again:
            return
        moved |= again
        sharp = again


def ease_grades(net: Net, before: dict[int, XYZ]) -> None:
    """The moved stretches keep the slope limit of the survey profile."""
    moved = {n for n in net.links if before.get(n) != net.xyz[n]}
    free = moved | {n for m in moved for e in net.links[m] for n in (e.a, e.b)}
    free -= {PORTAL, JOIN}
    level = {n: net.y(n) for n in net.links}
    edges = [(e.a, e.b, dist(net.at(e.a), net.at(e.b)) * GRADE) for e in net.edges if e.a in free or e.b in free]
    for _ in range(400):
        worst = 0.
        for a, b, limit in edges:
            over = abs(level[b] - level[a]) - limit
            if over <= 0:
                continue
            worst = max(worst, over)
            share = over / ((a in free) + (b in free)) * (1 if level[b] > level[a] else -1)
            level[a] += share * (a in free)
            level[b] -= share * (b in free)
        if worst < .003:
            break
    for n in free:
        x, z = net.at(n)
        net.put(n, x, level[n], z)


def round_crests(net: Net) -> None:
    """The slope changes by at most CREST from one sample to the next, so no car lands on a fold."""
    level = {n: net.xyz[n][1] / 100 for n in net.links}
    inner, moved = {}, set()
    for n, links in net.links.items():
        if len(links) == 2 and n not in (PORTAL, JOIN):
            p, q = (e.b if e.a == n else e.a for e in links)
            inner[n] = p, q, dist(net.at(n), net.at(p)), dist(net.at(n), net.at(q))
    sharp = set(inner)
    for _ in range(400):
        again = set()
        for n in sharp & set(inner):
            p, q, u, v = inner[n]
            if abs((level[p] - level[n]) / u + (level[q] - level[n]) / v) > CREST:
                level[n] += .5 * ((level[p] * v + level[q] * u) / (u + v) - level[n])
                again |= {p, n, q}
                moved.add(n)
        if not again:
            break
        sharp = again
    for n in moved:
        x, z = net.at(n)
        net.put(n, x, level[n], z)


def resample(net: Net) -> None:
    """Samples stay at most 10 m apart after the moves."""
    for e in net.edges:
        (x, z), (u, w) = net.at(e.a), net.at(e.b)
        count, path = ceil((dist((x, z), (u, w)) - .02) / 10), [e.a]
        if count < 2:
            continue
        for k in range(1, count):
            t = k / count
            net.put(net.fresh, x + (u - x) * t, net.y(e.a) + (net.y(e.b) - net.y(e.a)) * t, z + (w - z) * t)
            path.append(net.fresh)
            net.fresh -= 1
        net.replace([e], [e._replace(a=p, b=q) for p, q in zip(path, path[1:] + [e.b])])
