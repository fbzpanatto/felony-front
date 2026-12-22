import heapq
import math

CLOSE_M, SMOOTH_PASSES, RAMP_GRADE = 60., 40, .10
EASE_PASSES, EASE_RINGS = 4, 3


def smooth_decks(free: set[int], adjacent: dict, height: dict, run, sign: dict, bounds) -> None:
    """Even out each deck: a bridge never dips between two crossings, a tunnel never bumps up between them.

    Each crossing lifts its own point of the deck with a 10% cone, so a viaduct over several streets came out as a
    row of waves (Bernardino Tranchesi by MASP swung 6 m in 200 m). Fill the dips shorter than twice CLOSE_M, then
    relax the profile; `bounds(n, h)` puts every node back inside its clearance and ramp limits."""
    before = {n: height[n] for n in free}
    for direction in (1, -1):
        nodes = {n for n in free if sign.get(n) == direction}
        if not nodes:
            continue
        pick = max if direction > 0 else min
        spread = lambda values, choose: {n: choose(values[m] for m in near(n, nodes, adjacent, run, values)) for n in nodes}
        values = {n: height[n] for n in nodes} | {m: height[m] for n in nodes for m in adjacent[n] if m not in nodes}
        grown = spread(values, pick)
        closed = spread(values | grown, min if direction > 0 else max)
        for n in nodes:
            height[n] = bounds(n, pick(height[n], closed[n]))
    for _ in range(SMOOTH_PASSES):
        for n in sorted(free & sign.keys()):
            links = adjacent[n]
            weights = [1 / max(run(n, m), .5) for m in links]
            mean = sum(w * height[m] for w, m in zip(weights, links)) / sum(weights)
            height[n] = bounds(n, (height[n] + mean) / 2)
    keep_grades(before, adjacent, height, run)


def near(start: int, nodes: set[int], adjacent: dict, run, values: dict) -> list[int]:
    best, queue = {start: 0.}, [(0., start)]
    while queue:
        d, n = heapq.heappop(queue)
        if d > best[n] or n not in nodes and n != start:
            continue
        for m in adjacent[n]:
            nd = d + run(n, m)
            if m in values and nd <= CLOSE_M and nd < best.get(m, math.inf):
                best[m] = nd
                heapq.heappush(queue, (nd, m))
    return list(best)


def keep_grades(before: dict, adjacent: dict, height: dict, run) -> None:
    """Undo the smoothing wherever it made a stretch steeper than both the ramp limit and what it was."""
    grade = lambda a, b, h: abs(h(a) - h(b)) / max(run(a, b), 1e-6)
    old = lambda n: before.get(n, height[n])
    while True:
        steep = {n for n in before for m in adjacent[n]
                 if height[n] != before[n] and grade(n, m, height.__getitem__) > max(RAMP_GRADE, grade(n, m, old)) + .005}
        if not steep:
            return
        for n in steep:
            height[n] = before[n]


def ease_grades(changed: set[int], adjacent: dict, height: dict, run, fixed: set[int]) -> set[int]:
    """Round the grade breaks solving leaves at the foot of each ramp and trench; returns every node it touched."""
    near = set(changed)
    for _ in range(EASE_RINGS):
        near |= {m for n in near for m in adjacent[n]}
    near -= fixed
    order = sorted(near)
    for _ in range(EASE_PASSES):
        mean = {}
        for n in order:
            links = adjacent[n]
            weights = [1 / max(run(n, m), .5) for m in links]
            mean[n] = sum(w * height[m] for w, m in zip(weights, links)) / sum(weights)
        for n, v in mean.items():
            height[n] += .5 * (v - height[n])
    return near
