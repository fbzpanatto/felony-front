from collections import defaultdict
from math import dist, hypot

from islets import DETOUR_M, _chains, _directions, _half, _length, _nodes, _reaches
from network import Edge
from osm_tags import lanes, layer

# A street lying inside a wider parallel street's game pavement for most of its length is drawn twice: two kerb sets
# and dash rows out of phase (Rua Estela inside Avenida 23 de Maio). Drop it when every route it carried survives.
COVER, PARALLEL_COS, SAMPLE_M, PASSES = .8, .94, 3., 3
# Only a minor street gives way, to one clearly wider. Dropping an avenue or a merged carriageway (negative id) inside
# a same-width twin left long stretches without kerbs or asphalt.
WIDER_M, MINOR = 1., {'residential', 'unclassified', 'service', 'living_street', 'tertiary', 'tertiary_link',
                      'secondary_link', 'primary_link', 'trunk_link'}
# A dead-end branch whose tip stops inside or just short of another street is a leftover: a kerb nub in the other
# street and a strip of asphalt to nowhere (Rua Simão Pereira at Avenida Armando Ferrentini). The merge half widths
# run a few metres under the game's, so 8 m here is about 2 m of kerb in game.
STUB_M, STUB_GAP_M, STUB_ALONG_M = 150., 8., 30.
SAME_LINE_M = 3.


class _Index:
    def __init__(self, edges, points, ways):
        self.cells, self.points, self.ways = defaultdict(list), points, ways
        for e in edges:
            (x1, z1), (x2, z2) = points[e.a], points[e.b]
            for i in range(int(min(x1, x2) // 50) - 1, int(max(x1, x2) // 50) + 2):
                for j in range(int(min(z1, z2) // 50) - 1, int(max(z1, z2) // 50) + 2):
                    self.cells[i, j].append(e)

    def near(self, x, z):
        return self.cells.get((int(x // 50), int(z // 50)), ())

    def inside(self, x, z, own: set, width: float, heading=None) -> float | None:
        """Gap to the edge of the nearest other street at least `width` wide holding (x, z), else None."""
        best = None
        for e in self.near(x, z):
            if e in own or layer(self.ways[e.way]['tags']):
                continue
            (x1, z1), (x2, z2) = self.points[e.a], self.points[e.b]
            dx, dz = x2 - x1, z2 - z1
            length = hypot(dx, dz)
            if length < 1e-6:
                continue
            if heading and abs(dx * heading[0] + dz * heading[1]) / length < PARALLEL_COS:
                continue
            t = max(0., min(1., ((x - x1) * dx + (z - z1) * dz) / length ** 2))
            half = _half(self.ways[e.way], e.one_way)
            if half < width + WIDER_M:
                continue
            gap = hypot(x1 + t * dx - x, z1 + t * dz - z) - half
            best = gap if best is None else min(best, gap)
        return best


def _plain(run, ways, keep) -> bool:
    tags = [ways[e.way]['tags'] for e, _ in run]
    return not any(layer(t) or t.get('junction') == 'roundabout' for t in tags) and not set(_nodes(run)) & keep


def _graph(runs, points):
    graph = defaultdict(list)
    for c, run in enumerate(runs):
        ns, length = _nodes(run), _length(run, points)
        fw, bw = _directions(run)
        if fw:
            graph[ns[0]].append((ns[-1], length, c))
        if bw:
            graph[ns[-1]].append((ns[0], length, c))
    return graph


def _covered(run, points, ways, index) -> float:
    own = {e for e, _ in run}
    total = inside = 0.
    for e, _ in run:
        (x1, z1), (x2, z2) = points[e.a], points[e.b]
        length = dist((x1, z1), (x2, z2))
        if length < 1e-6:
            continue
        heading, steps = ((x2 - x1) / length, (z2 - z1) / length), max(1, int(length / SAMPLE_M))
        width = _half(ways[e.way], e.one_way)
        for k in range(steps):
            f = (k + .5) / steps
            gap = index.inside(x1 + f * (x2 - x1), z1 + f * (z2 - z1), own, width, heading)
            total += length / steps
            inside += length / steps if gap is not None and gap < 0 else 0
    return inside / total if total else 0.


def drop_doubles(edges: list[Edge], points: dict, ways: dict, keep: set[int]) -> tuple[list[Edge], int]:
    """Drop streets drawn inside a wider parallel street; returns the edges and the number of chains dropped."""
    dropped = 0
    for _ in range(PASSES):
        runs = _chains(edges)
        index, graph = _Index(edges, points, ways), _graph(runs, points)
        drop: set[Edge] = set()
        touched: set[int] = set()
        gone: set[int] = set()
        degree = defaultdict(int)
        for e in edges:
            degree[e.a] += 1
            degree[e.b] += 1
        minor = lambda run: all(e.way > 0 and ways[e.way]['tags'].get('highway') in MINOR for e, _ in run)
        candidates = [(c, _covered(run, points, ways, index)) for c, run in enumerate(runs) if _plain(run, ways, keep) and minor(run)]
        for c, cover in sorted(candidates, key=lambda x: -x[1]):
            if cover < COVER:
                break
            run, ns = runs[c], _nodes(runs[c])
            # A drop that leaves a dead end draws a kerb cap across the street it served.
            if ns[0] in touched or ns[-1] in touched or min(degree[ns[0]], degree[ns[-1]]) < 3:
                continue
            fw, bw = _directions(run)
            limit = _length(run, points) + DETOUR_M
            pruned = defaultdict(list, {n: [a for a in arms if a[2] != c and a[2] not in gone] for n, arms in graph.items()})
            if (fw and not _reaches(pruned, ns[0], ns[-1], limit)) or (bw and not _reaches(pruned, ns[-1], ns[0], limit)):
                continue
            drop.update(e for e, _ in run)
            touched |= {ns[0], ns[-1]}
            gone.add(c)
            dropped += 1
        if not drop:
            break
        edges = [e for e in edges if e not in drop]
    return edges, dropped


def drop_stubs(edges: list[Edge], points: dict, ways: dict, keep: set[int]) -> tuple[list[Edge], int]:
    """Drop short dead-end branches ending inside or just short of another street; returns edges and branches dropped."""
    degree = defaultdict(int)
    for e in edges:
        degree[e.a] += 1
        degree[e.b] += 1
    index, drop, dropped = _Index(edges, points, ways), set(), 0
    for run in _chains(edges):
        ns = _nodes(run)
        tip = ns[0] if degree[ns[0]] == 1 else ns[-1] if degree[ns[-1]] == 1 else None
        if tip is None or ns[0] == ns[-1] or degree[ns[0]] == degree[ns[-1]] == 1 or not _plain(run, ways, keep):
            continue
        if _length(run, points) > STUB_M:
            continue
        root = ns[-1] if tip == ns[0] else ns[0]
        # The street it branches from counts only once the tip runs on alongside it (Simão Pereira beside Ferrentini).
        arms = {e for e in index.near(*points[root]) if root in (e.a, e.b)} if dist(points[tip], points[root]) < STUB_ALONG_M else set()
        own = arms | {e for e, _ in run}
        gap = index.inside(*points[tip], own, 0.)
        if gap is None or gap > STUB_GAP_M:
            continue
        drop.update(e for e, _ in run)
        dropped += 1
    return [e for e in edges if e not in drop], dropped


def drop_returns(edges: list[Edge], keep: set[int]) -> tuple[list[Edge], int]:
    """Drop one-way streets that only lead back to where they came from: no car can turn round at their end."""
    onward = defaultdict(set)
    for e in edges:
        onward[e.a].add(e.b)
        if not e.one_way:
            onward[e.b].add(e.a)
    kept = [e for e in edges if not e.one_way or e.b in keep or onward[e.b] - {e.a}]
    return kept, len(edges) - len(kept)


def pair_up(edges: list[Edge], points: dict, ways: dict) -> tuple[list[Edge], int]:
    """Make one two-way street of two one-way ones that lie on one line, one each way.

    A collapsed islet leaves both halves of a divided street between the same junctions, with their lanes head on. The way
    back can also run on over the two-way street that leads there."""
    leaving, both = defaultdict(list), {n for e in edges if not e.one_way for n in ((e.a, e.b), (e.b, e.a))}
    for e in edges:
        if e.one_way:
            leaving[e.a].append(e)

    def back(e: Edge, f: Edge) -> bool:
        if f in pairs or layer(ways[e.way]['tags']) != layer(ways[f.way]['tags']):
            return False
        (x, y), (p, q), (u, v) = points[e.a], points[f.a], points[f.b]
        beside = abs((u - p) * (y - q) - (v - q) * (x - p)) / (dist((p, q), (u, v)) or 1.)
        return f.b == e.a or (f.b, e.a) in both and beside < SAME_LINE_M and dist((x, y), (p, q)) < dist((p, q), (u, v))

    synthetic, pairs = min([0, *ways]) - 1, {}
    for e in edges:
        other = next((f for f in leaving[e.b] if e.one_way and e not in pairs and back(e, f)), None)
        if not other:
            continue
        count = max(2, *(lanes(ways[w]['tags'], True)[0] for w in (e.way, other.way)))
        ways[synthetic] = dict(tags={**ways[e.way]['tags'], 'oneway': 'no', 'lanes': str(count + count % 2)}, nodes=[])
        pairs[e], pairs[other] = Edge(synthetic, e.a, e.b, False), None
        synthetic -= 1
    return [f for f in (pairs.get(e, e) for e in edges) if f], len(pairs) // 2


def _self_check() -> None:
    ways = {1: {'tags': {'highway': 'trunk', 'lanes': '5', 'oneway': 'yes'}}, 2: {'tags': {'highway': 'residential'}},
            3: {'tags': {'highway': 'residential'}}, 4: {'tags': {'highway': 'residential', 'oneway': 'yes'}}}
    points = {1: (0., 0.), 2: (200., 0.), 3: (20., 4.), 4: (180., 4.), 7: (100., 0.), 9: (-50., 0.), 10: (250., 0.),
              5: (100., 60.), 8: (100., 9.)}
    avenue = [Edge(1, 9, 1, True), Edge(1, 1, 7, True), Edge(1, 7, 2, True), Edge(1, 2, 10, True)]
    side = lambda way, one: [Edge(way, 1, 3, one), Edge(way, 3, 4, one), Edge(way, 4, 2, one)]
    assert drop_doubles(avenue + side(2, False), points, ways, set())[1] == 0, 'the two-way double is the only way back'
    assert drop_doubles(avenue + side(4, True), points, ways, set())[1] == 1, 'a same-way double inside the avenue goes'
    stub = [Edge(3, 5, 8, False)]
    kept, n = drop_stubs(avenue + [Edge(3, 7, 5, False), Edge(3, 5, 10, False)] + stub, points, ways, set())
    assert n == 1 and stub[0] not in kept, 'a branch dying inside the avenue goes'
    back = Edge(4, 2, 5, True)
    assert drop_returns(avenue + [back, Edge(4, 5, 2, True)], {10})[0] == avenue + [Edge(4, 5, 2, True)], 'a way in and back out goes'
    both, n = pair_up(avenue + [Edge(4, 1, 5, True), Edge(4, 5, 1, True)], points, ways)
    assert n == 1 and not both[-1].one_way and len(both) == len(avenue) + 1, 'two halves on one line become one street'
    del ways[both[-1].way]


_self_check()
