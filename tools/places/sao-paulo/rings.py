import math
from collections import Counter

from level_spacing import half_width
from network import Edge, Point

ISLAND_M = 1.5


def even_rings(edges: list[Edge], points: dict[int, Point], ways: dict) -> int:
    """Space the nodes of a roundabout evenly between its arms; returns the nodes moved.

    Rounding its bends leaves slivers of road, where the client folds the island's kerb and drops it. A ring too
    small for an island keeps them on purpose: a kerb there would be a stump in the middle of the junction."""
    degree = Counter(n for e in edges for n in (e.a, e.b))
    after = {e.a: e for e in edges if ways[e.way]['tags'].get('junction') == 'roundabout'}
    done, moved = set(), 0
    for first in [n for n in after if degree[n] != 2]:
        if first in done:
            continue
        ring = [first]
        while (n := after[ring[-1]].b) in after and n not in ring:
            ring.append(n)
        done.update(ring)
        road = after[first]
        length = sum(math.dist(points[n], points[after[n].b]) for n in ring)
        if n != first or length / math.tau - half_width(ways[road.way]['tags'], road.one_way) < ISLAND_M:
            continue
        arms = [i for i, n in enumerate([*ring, first]) if degree[n] != 2]
        for i, j in zip(arms, arms[1:]):
            moved += even([*ring, first][i:j + 1], points)
    return moved


def even(run: list[int], points: dict[int, Point]) -> int:
    old, along, k = [points[n] for n in run], [0.], 0
    for a, b in zip(old, old[1:]):
        along.append(along[-1] + math.dist(a, b))
    for i, n in enumerate(run[1:-1], 1):
        at = along[-1] * i / (len(run) - 1)
        while along[k + 1] < at:
            k += 1
        t = (at - along[k]) / (along[k + 1] - along[k])
        points[n] = tuple(p + (q - p) * t for p, q in zip(old[k], old[k + 1]))
    return len(run) - 2
