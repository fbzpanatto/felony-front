from collections import defaultdict
from math import dist

from network import Edge

# A dead end this short is a driveway or a mapping stub; drawn as a street it is a bulb that bulges the kerb across the road.
SPUR_M = 15


def prune_spurs(edges: list[Edge], points: dict, keep: set[int]) -> tuple[list[Edge], int]:
    links = defaultdict(list)
    for e in edges:
        links[e.a].append(e)
        links[e.b].append(e)
    drop: set[Edge] = set()
    spurs = 0
    for start in sorted(n for n, ls in links.items() if len(ls) == 1 and n not in keep):
        chain, node, edge, length = [], start, links[start][0], 0.0
        while True:
            chain.append(edge)
            length += dist(points[edge.a], points[edge.b])
            node = edge.b if node == edge.a else edge.a
            if len(links[node]) != 2 or node in keep:
                break
            edge = links[node][0] if links[node][1] == edge else links[node][1]
        if len(links[node]) < 3 or length >= SPUR_M:
            continue
        drop.update(chain)
        spurs += 1
    return [e for e in edges if e not in drop], spurs


def _self_check() -> None:
    pts = {1: (0, 0), 2: (100, 0), 3: (50, 0), 4: (50, 8), 5: (50, -40), 6: (200, 0)}
    roads = [Edge(1, 1, 3, False), Edge(1, 3, 2, False), Edge(2, 3, 4, False), Edge(3, 3, 5, False), Edge(1, 2, 6, False)]
    kept, n = prune_spurs(roads, pts, set())
    assert n == 1 and Edge(2, 3, 4, False) not in kept and Edge(3, 3, 5, False) in kept, kept


_self_check()
