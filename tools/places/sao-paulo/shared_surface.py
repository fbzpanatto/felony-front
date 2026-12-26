import math
from collections import defaultdict

from level_spacing import half_width
from network import Edge

# Two kerbs .7 m out and the 1.4 m an island nose needs between them: nearer than that, two pavements are one surface.
CLEAR_M, SLACK_M, PARALLEL, CELL_M, STEP_M = 2.8, .15, .7, 40., 25.

Step = tuple[int, int]
Foot = tuple[int, int, float, Step]


def shared_surface(edges: list[Edge], ways: dict, xyz: dict, ramps: set[int]) -> dict[Step, Foot]:
    """The samples of each ramp that still lie on the pavement of the road it leaves, by fork and sample: the place on
    that road, and the step before it.

    One surface is drawn there, so the ramp keeps the height of its avenue until a kerb fits between the two. Where two
    ramps part, the narrower one follows the wider one. The search walks both roads side by side from their fork."""
    half = {e: half_width(ways[e.way]['tags'] if e.way in ways else {}, e.one_way) for e in edges}
    at, grid = defaultdict(list), defaultdict(list)
    for e in edges:
        at[e.a].append(e)
        at[e.b].append(e)
        (x, _, z), (u, _, w) = xyz[e.a], xyz[e.b]
        grid[math.floor((x + u) / 200 / CELL_M), math.floor((z + w) / 200 / CELL_M)].append(e)
    ties: dict[Step, Foot] = {}
    for hub in sorted(n for n, es in at.items() if len(es) > 2 and any(far(e, n) in ramps for e in es)):
        # The road that carries on, or the wider one, holds the height; the others follow it.
        arms = sorted(at[hub], key=lambda e: (far(e, hub) in ramps, -half[e], e))
        for i, first in enumerate(arms):
            queue = [(first, hub, set(arms[:i]) | {e for e in arms if far(e, hub) not in ramps} - {first})]
            while queue:
                edge, before, hosts = queue.pop()
                n = far(edge, before)
                if (hub, n) in ties or n not in ramps:
                    continue
                found = [g for g in beside(n, edge, xyz, half, grid) if g[2] in hosts]
                if not found:
                    continue
                _, k, f = min(found)
                ties[hub, n] = (f.a, f.b, k, (hub, before))
                ahead = along(f, at, xyz, {n, before})
                queue += [(e, n, ahead) for e in at[n] if e != edge]
    return ties


def far(e: Edge, n: int) -> int:
    return e.b if e.a == n else e.a


def along(start: Edge, at: dict, xyz: dict, closed: set[int]) -> set[Edge]:
    """The samples of the road within STEP_M of one of its samples, without crossing over to the ramp."""
    found, queue = {start}, [(start.a, 0.), (start.b, 0.)]
    while queue:
        n, run = queue.pop()
        if n in closed or run > STEP_M:
            continue
        for e in at[n]:
            if e not in found:
                found.add(e)
                queue.append((far(e, n), run + math.dist(xyz[e.a][::2], xyz[e.b][::2]) / 100))
    return found


def beside(n: int, edge: Edge, xyz: dict, half: dict, grid: dict) -> list[tuple[float, float, Edge]]:
    """The samples of other roads whose pavement is too near sample `n` for a kerb between them: gap, place along it, sample."""
    x, z = xyz[n][0] / 100, xyz[n][2] / 100
    tx, tz = (xyz[edge.b][0] - xyz[edge.a][0]) / 100, (xyz[edge.b][2] - xyz[edge.a][2]) / 100
    ci, cj = math.floor(x / CELL_M), math.floor(z / CELL_M)
    found = []
    for f in (f for i in (-1, 0, 1) for j in (-1, 0, 1) for f in grid.get((ci + i, cj + j), ())):
        if n in (f.a, f.b):
            continue
        a, b, c, d = xyz[f.a][0] / 100, xyz[f.a][2] / 100, xyz[f.b][0] / 100, xyz[f.b][2] / 100
        span = math.hypot(c - a, d - b)
        if not span or abs((c - a) * tx + (d - b) * tz) < PARALLEL * span * math.hypot(tx, tz):
            continue
        k = ((x - a) * (c - a) + (z - b) * (d - b)) / span ** 2
        gap = math.hypot(a + k * (c - a) - x, b + k * (d - b) - z) - half[edge] - half[f]
        if -.05 <= k <= 1.05 and gap < CLEAR_M - SLACK_M:
            found.append((gap, k, f))
    return found
