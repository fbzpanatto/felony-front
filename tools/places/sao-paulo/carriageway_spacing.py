import math
from collections import defaultdict
from heapq import heapify, heappop, heappush

from network import Edge
from portal import PORTALS
from osm_tags import lanes

LANE_M, EDGE_M, MEDIAN_M = 5.94, .3, 1.
PARALLEL_MIN_GAP_M, MAX_PUSH_M, CELL_M, PASSES = 5., 6., 30., 2
TAPER, SIDEWAYS = .1, .4


def half_width(tags: dict) -> float:
    count = lanes(tags, True)[0]
    return LANE_M * (count / 2 if count > 1 else .75) + EDGE_M


def separate(edges: list[Edge], points: dict, ways: dict) -> int:
    """Push apart opposite one-way carriageways whose game pavement would overlap; returns the nodes moved.

    Bridges and tunnels move too: a deck beside its opposite carriageway at the same height overlaps it like any street."""
    fixed = set(PORTALS)
    return len(set().union(*(spread(edges, points, ways, fixed) for _ in range(PASSES))))


def spread(edges: list[Edge], points: dict, ways: dict, fixed: set[int]) -> set[int]:
    one_way = [e for e in edges if e.one_way and e.way in ways]
    grid = defaultdict(list)
    for e in one_way:
        (x, y), (u, v) = points[e.a], points[e.b]
        for i in range(math.floor(min(x, u) / CELL_M), math.floor(max(x, u) / CELL_M) + 1):
            for j in range(math.floor(min(y, v) / CELL_M), math.floor(max(y, v) / CELL_M) + 1):
                grid[i, j].append(e)
    push: dict[int, tuple[float, float]] = {}
    for e in one_way:
        (x0, y0), (x1, y1) = points[e.a], points[e.b]
        length = math.hypot(x1 - x0, y1 - y0)
        if not length:
            continue
        tx, ty = (x1 - x0) / length, (y1 - y0) / length
        own = half_width(ways[e.way]['tags'])
        for n in (e.a, e.b):
            if n in fixed:
                continue
            x, y = points[n]
            near = {f for a in (-1, 0, 1) for b in (-1, 0, 1) for f in grid[math.floor(x / CELL_M) + a, math.floor(y / CELL_M) + b]}
            for f in sorted(near):
                if n in (f.a, f.b) or f.way == e.way:
                    continue
                (p, q), (r, w) = points[f.a], points[f.b]
                span = math.hypot(r - p, w - q)
                if not span or ((r - p) * tx + (w - q) * ty) / span > -.9:
                    continue
                k = ((x - p) * (r - p) + (y - q) * (w - q)) / span ** 2
                if not 0 < k < 1:
                    continue
                cx, cy = p + k * (r - p), q + k * (w - q)
                gap = math.hypot(x - cx, y - cy)
                need = own + half_width(ways[f.way]['tags']) + MEDIAN_M
                if gap < PARALLEL_MIN_GAP_M or gap >= need:
                    continue
                amount = min((need - gap) / 2, MAX_PUSH_M)
                if amount > math.hypot(*push.get(n, (0., 0.))):
                    push[n] = ((x - cx) / gap * amount, (y - cy) / gap * amount)
    ease_in(push, one_way, points, fixed)
    for n, (dx, dy) in push.items():
        points[n] = (points[n][0] + dx, points[n][1] + dy)
    return set(push)


def ease_in(push: dict[int, tuple[float, float]], edges: list[Edge], points: dict, fixed: set[int]) -> None:
    """Fade each shift out along its road: a node pushed on its own would jog the carriageway sideways."""
    along = defaultdict(list)
    for e in edges:
        (x, y), (u, v) = points[e.a], points[e.b]
        if length := math.hypot(u - x, v - y):
            for n, m in ((e.a, e.b), (e.b, e.a)):
                along[n].append((m, length, (u - x) / length, (v - y) / length))
    queue, done = [(-math.hypot(*p), n) for n, p in push.items()], set()
    heapify(queue)
    while queue:
        size, n = heappop(queue)
        if n in done:
            continue
        done.add(n)
        ux, uy = push[n][0] / -size, push[n][1] / -size
        for m, length, tx, ty in along[n]:
            rest, (px, py) = -size - length * TAPER, push.get(m, (0., 0.))
            if m in done or m in fixed or abs(ux * tx + uy * ty) > SIDEWAYS or px * ux + py * uy < 0 or rest <= math.hypot(px, py):
                continue
            push[m] = (ux * rest, uy * rest)
            heappush(queue, (-rest, m))
