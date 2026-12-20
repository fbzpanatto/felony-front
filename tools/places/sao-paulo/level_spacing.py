import heapq
import math
from collections import defaultdict

from network import PORTAL, Edge
from osm_tags import lanes, layer

LANE_M, EDGE_M, GAP_M = 5.94, .3, 1.
CLEAR_M, PARALLEL_DOT, MAX_PUSH_M, SEAM_M, CELL_M = 4.5, .87, 10., 12., 40.
EASE, STEPS, LINKED_M, PIN_M = .8, 12, 45., 12.


def half_width(tags: dict, one_way: bool) -> float:
    count = lanes(tags, one_way)[0]
    return LANE_M * (count / 2 if count > 1 else .75) + EDGE_M


def clear_sides(edges: list[Edge], ways: dict, xyz: dict) -> int:
    """Move ground streets sideways off a bridge or tunnel running beside them; returns the nodes moved.

    Real streets a few metres apart overlap at game lane widths. The structure stays put and the ground street gives
    way unless the decks are high enough apart to stack. Pushing ground streets off each other made overlaps worse."""
    level = {e.way: layer(ways[e.way]['tags']) if e.way in ways else 0 for e in edges}
    incident = defaultdict(list)
    for e in edges:
        incident[e.a].append(e)
        incident[e.b].append(e)
    flat = lambda n: tuple(c / 100 for c in xyz[n])
    seams = defaultdict(list)
    for n, es in incident.items():
        if len({bool(level[e.way]) for e in es}) > 1:
            x, _, z = flat(n)
            seams[math.floor(x / CELL_M), math.floor(z / CELL_M)].append((x, z))
    movable = {n for n, es in incident.items()
               if len(es) == 2 and n != PORTAL and not any(level[e.way] for e in es) and not near(flat(n), seams)}
    grid = defaultdict(list)
    for f in edges:
        (x, _, z), (u, _, w) = flat(f.a), flat(f.b)
        for i in range(math.floor(min(x, u) / CELL_M), math.floor(max(x, u) / CELL_M) + 1):
            for j in range(math.floor(min(z, w) / CELL_M), math.floor(max(z, w) / CELL_M) + 1):
                grid[i, j].append(f)
    push: dict[int, tuple[float, float]] = {}
    for n in sorted(movable):
        x, y, z = flat(n)
        a, b = (next(m for m in (e.a, e.b) if m != n) for e in incident[n])
        tx, tz = (xyz[b][0] - xyz[a][0]) / 100, (xyz[b][2] - xyz[a][2]) / 100
        if not math.hypot(tx, tz):
            continue
        own_edge = incident[n][0]
        own = half_width(ways[own_edge.way]['tags'], own_edge.one_way)
        linked = None
        for f in sorted({f for i in (-1, 0, 1) for j in (-1, 0, 1) for f in grid[math.floor(x / CELL_M) + i, math.floor(z / CELL_M) + j]}):
            if f.way == own_edge.way or n in (f.a, f.b) or not level[f.way]:
                continue
            (p, q, r), (s, t, v) = flat(f.a), flat(f.b)
            span = math.hypot(s - p, v - r)
            if not span or abs((s - p) * tx + (v - r) * tz) / span / math.hypot(tx, tz) < PARALLEL_DOT:
                continue
            k = ((x - p) * (s - p) + (z - r) * (v - r)) / span ** 2
            if not 0 < k < 1:
                continue
            cx, cz, cy = p + k * (s - p), r + k * (v - r), q + k * (t - q)
            gap = math.hypot(x - cx, z - cz)
            need = own + half_width(ways[f.way]['tags'], f.one_way) + GAP_M
            if gap < 1 or gap >= need or abs(y - cy) >= CLEAR_M:
                continue
            linked = linked if linked is not None else reach(n, incident, flat, LINKED_M)
            # Streets that meet within a few metres share pavement on purpose (forks, slip roads).
            if f.a in linked or f.b in linked:
                continue
            amount = min(need - gap, MAX_PUSH_M)
            if amount > math.hypot(*push.get(n, (0., 0.))):
                push[n] = ((x - cx) / gap * amount, (z - cz) / gap * amount)
    shift = dict(push)
    for _ in range(STEPS):
        # Ease each push out along the street so the move reads as a gentle curve, never a kink.
        nxt = dict(shift)
        for n in movable:
            around = [shift.get(next(m for m in (e.a, e.b) if m != n), (0., 0.)) for e in incident[n]]
            best = max(around, key=lambda d: math.hypot(*d))
            eased = (best[0] * EASE, best[1] * EASE)
            if math.hypot(*eased) > math.hypot(*nxt.get(n, (0., 0.))):
                nxt[n] = eased
        shift = nxt
    pinned = distance_to(set(incident) - movable, incident, flat, PIN_M)
    for n, (dx, dz) in shift.items():
        # Junctions, seams and structures never move, so the shift fades to nothing before reaching them.
        scale = min(1., pinned.get(n, PIN_M) / PIN_M)
        x, y, z = xyz[n]
        xyz[n] = (round(x + dx * scale * 100), y, round(z + dz * scale * 100))
    return sum(1 for n, d in shift.items() if math.hypot(*d) * min(1., pinned.get(n, PIN_M) / PIN_M) > .05)


def reach(start: int, incident: dict, flat, limit: float) -> set[int]:
    return set(distance_to({start}, incident, flat, limit))


def distance_to(sources: set[int], incident: dict, flat, limit: float) -> dict[int, float]:
    best = {n: 0. for n in sources}
    queue = [(0., n) for n in sources]
    heapq.heapify(queue)
    while queue:
        d, n = heapq.heappop(queue)
        if d > best.get(n, math.inf):
            continue
        for e in incident[n]:
            m = e.b if e.a == n else e.a
            nd = d + math.dist(flat(n)[::2], flat(m)[::2])
            if nd < limit and nd < best.get(m, math.inf):
                best[m] = nd
                heapq.heappush(queue, (nd, m))
    return best


def near(p: tuple, grid: dict) -> bool:
    i, j = math.floor(p[0] / CELL_M), math.floor(p[2] / CELL_M)
    return any(math.hypot(p[0] - x, p[2] - z) < SEAM_M for a in (-1, 0, 1) for b in (-1, 0, 1) for x, z in grid[i + a, j + b])
