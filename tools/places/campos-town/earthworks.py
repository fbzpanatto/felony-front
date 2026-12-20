import heapq
from collections import defaultdict
from math import dist, floor

from avenues import CAPIVARI
from network import PORTAL, Edge, Point
from street_profile import smooth_deck

Graph = dict[int, list[tuple[int, float]]]


def bank_limits(graph: Graph, junctions: Graph, levels: dict[int, float], points: dict[int, Point], edges: list[Edge],
                ways: dict, grade: float) -> Graph:
    """Bound the bank between neighboring streets without adding traffic links."""
    limits = {n: [(m, max(rise, abs(levels[n]-levels[m]))) for m, rise in links]
              for n, links in junctions.items()}
    # The inner shoulder travels much less distance than the center of a hairpin.
    for n, links in graph.items():
        if len(links) != 2:
            continue
        (a, run_a), (b, run_b) = links
        x, y = points[n]
        u, v = points[a]
        s, t = points[b]
        area = abs((u-x)*(t-y) - (v-y)*(s-x))
        if not area:
            continue
        radius = run_a * run_b * dist(points[a],points[b]) / (2*area*grade**2)
        if radius >= 20:
            continue
        scale = max(.10, 1 - 7 / radius)
        for m, run in links:
            limits[n].append((m, run*scale))
            limits[m].append((n, run*scale))
    for e in edges:
        if e.way > 0 and ways[e.way]['tags'].get('junction') == 'roundabout':
            rise = dist(points[e.a], points[e.b]) * .003
            limits[e.a].append((e.b, rise))
            limits[e.b].append((e.a, rise))
    structures = {n for e in edges if e.way > 0 and
                  any(ways[e.way]['tags'].get(k) not in (None, 'no', '0') for k in ('bridge','tunnel','layer'))
                  for n in (e.a, e.b)}
    wide = {n for e in edges if e.way in (*CAPIVARI, 266394049, 229002381) for n in (e.a, e.b)}
    buckets = defaultdict(list)
    reach = 36
    for node, (x, y) in ((n, points[n]) for n in graph if n not in structures):
        i, j = floor(x / reach), floor(y / reach)
        # An uphill street needs its longitudinal grade across successive samples.
        local = {node: 0.}
        pending = [node]
        while pending:
            current = pending.pop()
            for other, rise in graph[current]:
                run = local[current] + rise / grade
                if run < local.get(other, reach):
                    local[other] = run
                    pending.append(other)
        for a in range(i-1, i+2):
            for b in range(j-1, j+2):
                for other in buckets[a,b]:
                    gap = dist(points[node], points[other])
                    if gap >= reach or local.get(other, reach*2) <= 1.14*gap+.6:
                        continue
                    # Reserve both roadbeds and a terrain sample on either side.
                    reserve = 19. + 7.5 * ((node in wide) + (other in wide))
                    rise = (.18 if node in wide or other in wide else .32) + .65 * max(0., gap - reserve)
                    limits[node].append((other, rise))
                    limits[other].append((node, rise))
        buckets[i,j].append(node)
    return limits


# Two Lipschitz envelopes give every intersection one common deck height.
def envelope(raw: dict[int, float], sign: int, limits: Graph) -> dict[int, float]:
    levels = {n: v * sign for n, v in raw.items()}
    queue = [(v, n) for n, v in levels.items()]
    heapq.heapify(queue)
    while queue:
        level, n = heapq.heappop(queue)
        if level > levels[n]:
            continue
        for other, rise in limits[n]:
            if level + rise < levels[other]:
                levels[other] = level + rise
                heapq.heappush(queue, (level + rise, other))
    return levels


def fit_banks(graph: Graph, junctions: Graph, original: dict[int, float], points: dict[int, Point],
              edges: list[Edge], ways: dict, grade: float, anchor=PORTAL, anchor_height=0.) -> dict[int, float]:
    limits = bank_limits(graph, junctions, original, points, edges, ways, grade)
    # Pin the summit locally. A global offset would move even unaffected streets.
    reach = envelope({n: 0. if n == anchor else float('inf') for n in graph}, 1, limits)

    def fit(values):
        low, high = envelope(values, 1, limits), envelope(values, -1, limits)
        return {n: max(anchor_height - reach[n], min(anchor_height + reach[n], (low[n] - high[n]) / 2)) for n in graph}

    fitted = fit(original)
    correction = smooth_deck(graph, {n: fitted[n] - original[n] for n in graph}, anchor, iterations=6)
    return fit({n: original[n] + correction[n] for n in graph})
