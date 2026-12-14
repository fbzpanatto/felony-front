import heapq
from math import dist

import numpy as np


def smooth_deck(graph: dict[int, list[tuple[int, float]]], levels: dict[int, float], portal: int, iterations: int = 36) -> dict[int, float]:
    index = {node: i for i, node in enumerate(graph)}
    values = np.array([levels[node] for node in graph])
    links = [(index[node], index[other], 1 / rise)
             for node, neighbors in graph.items() for other, rise in neighbors if rise > 0]
    src, dst, weight = np.asarray(links).T
    src, dst = src.astype(int), dst.astype(int)
    total = np.bincount(src, weight, minlength=len(values))
    active = total > 0
    active[index[portal]] = False
    # Reciprocal distance weights preserve constant grades across unevenly spaced samples.
    for _ in range(iterations):
        adjacent = np.bincount(src, weight * values[dst], minlength=len(values))
        values[active] += .5 * (adjacent[active] / total[active] - values[active])
    return dict(zip(graph, values.tolist()))


def junction_limits(graph: dict[int, list[tuple[int, float]]], grade: float, points: dict[int, tuple[float, float]]) -> dict[int, list[tuple[int, float]]]:
    # Narrow forks share pavement beyond the usual junction radius.
    distance = {}
    for node, links in graph.items():
        if len(links) < 3:
            continue
        x, y = points[node]
        arms = [((points[n][0]-x)*grade/rise, (points[n][1]-y)*grade/rise) for n,rise in links]
        spread = min(dist(a,b) for i,a in enumerate(arms) for b in arms[i+1:])
        distance[node] = min(0., 14. - 15. / max(.42,spread))
    queue = [(run, node) for node, run in distance.items()]
    heapq.heapify(queue)
    while queue:
        run, node = heapq.heappop(queue)
        if run > distance[node]:
            continue
        for other, rise in graph[node]:
            end = run + rise / grade
            if end < distance.get(other, 30.):
                distance[other] = end
                heapq.heappush(queue, (end, other))

    def limit(a: int, b: int, rise: float) -> float:
        # Limit the shared crossing first, then ease back into the surrounding grade.
        run = min(distance.get(a, 30.), distance.get(b, 30.)) + rise / grade / 2
        t = max(0., min(1., (run - 14.) / 16.))
        return rise * (.05 + .95 * t * t * (3 - 2 * t))

    return {a: [(b, limit(a, b, rise)) for b, rise in links] for a, links in graph.items()}
