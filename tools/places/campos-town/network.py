from collections import defaultdict
from math import dist
from typing import NamedTuple

Point = tuple[float, float]
PORTAL = 0
APPROACH = 229002388
JOIN = 2376435182
PERIMETER = (
    (-2400, 600), (-1250, -320), (-150, -240), (0, -60), (150, -800),
    (1200, -900), (2650, 50), (4400, 650), (5700, 1200), (6250, 3300),
    (5900, 4850), (4550, 5200), (3200, 5000), (1800, 4200), (200, 4050),
    (-2200, 3150),
)
EXTERNAL = {
    'Rodovia Monteiro Lobato', 'Estrada Municipal da Campista', 'Estrada para Pico do Itapeva',
    'Estrada Municipal Descansópolis', 'Estrada Municipal do Fojo', 'Estrada Municipal do Itapeva',
    'Caminho da Fé', 'Caminho da FÉ', 'Estrada do Monte Cristo',
}
CLASSES = {'primary', 'secondary', 'tertiary', 'primary_link', 'secondary_link', 'tertiary_link',
           'residential', 'living_street', 'unclassified'}


class Edge(NamedTuple):
    way: int
    a: int
    b: int
    one_way: bool


# Links outside the pack (a highway loop) that close one-way portals for the reachability test.
LINKS: list[Edge] = []


def inside(point: Point, perimeter=PERIMETER) -> bool:
    x, y = point
    odd = False
    for (u, v), (s, t) in zip(perimeter, perimeter[1:] + perimeter[:1]):
        if (v > y) != (t > y) and x < u + (s - u) * (y - v) / (t - v):
            odd = not odd
    return odd


def reachable(graph: dict[int, set[int]]) -> set[int]:
    seen = set()
    queue = [PORTAL]
    while queue:
        node = queue.pop()
        if node not in seen:
            seen.add(node)
            queue.extend(graph.get(node, set()) - seen)
    return seen


def round_trip(edges: list[Edge]) -> set[int]:
    forward, reverse = defaultdict(set), defaultdict(set)
    for _, a, b, one_way in [*edges, *LINKS]:
        forward[a].add(b)
        reverse[b].add(a)
        if not one_way:
            forward[b].add(a)
            reverse[a].add(b)
    return reachable(forward) & reachable(reverse)


def select(ways: dict[int, dict], points: dict[int, Point], barriers: set[int],
           perimeter=PERIMETER, classes=CLASSES, external=EXTERNAL) -> list[Edge]:
    allowed = {n for n, p in points.items() if inside(p, perimeter)} - barriers
    graph = defaultdict(set)
    candidates = []
    cuts = set()
    for wid, way in ways.items():
        tags = way['tags']
        if tags.get('name') in external:
            cuts.update(way['nodes'])
            continue
        if tags.get('highway') not in classes:
            continue
        if any(tags.get(k) in {'private', 'no', 'customers'} for k in ('access', 'vehicle', 'motor_vehicle', 'motorcar')):
            continue
        nodes = way['nodes']
        if wid == APPROACH:
            nodes = [PORTAL, JOIN]
        elif 'SP-123' in tags.get('ref', '') and any(points[n][1] < 0 for n in nodes):
            continue
        direction = tags.get('oneway', 'yes' if tags.get('junction') == 'roundabout' else 'no')
        if direction == '-1':
            nodes = nodes[::-1]
        for a, b in zip(nodes, nodes[1:]):
            if a not in allowed or b not in allowed:
                if a not in barriers and b not in barriers:
                    cuts.update({a, b} & allowed)
                continue
            if dist(points[a], points[b]) < 0.01:
                raise ValueError(f'Degenerate road {wid} at {a}, {b}')
            graph[a].add(b)
            graph[b].add(a)
            candidates.append(Edge(wid, a, b, direction in ('yes', '1', 'true', '-1')))

    # End cut approaches at the last junction, never at the survey boundary.
    for node in sorted(cuts):
        while len(graph[node]) == 1 and node != PORTAL:
            other = graph[node].pop()
            graph[other].remove(node)
            node = other
    kept = [e for e in candidates if e.b in graph[e.a]]
    connected = round_trip(kept)
    return [e for e in kept if e.a in connected and e.b in connected]
