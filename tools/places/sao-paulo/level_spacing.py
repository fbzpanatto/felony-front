import math
from collections import defaultdict
from heapq import heapify, heappop, heappush
from typing import NamedTuple

import numpy as np

from network import Edge
from osm_tags import lanes
from portal import PORTALS

LANE_M, EDGE_M = 5.94, .3
# Two kerbs .7 m out and the 1.4 m an island nose needs between them; the spare keeps a rounded corner from closing it.
CLEAR_M, SPARE_M = 2.8, .3
# Closer in height than this two roads share one surface; further apart than HEADROOM_M one passes over the other.
LEVEL_M, HEADROOM_M, PARALLEL, TWIN, SAME_ROAD_M = .2, 4.8, .7, .9, 60.
# Extra metres sideways per metre from where two roads part, and how far along its road a shift may spread.
TAPER, MEET_M, SPREAD_M, GUARD_M, CELL_M = .25, 120., 200., 8., 60.
FADE, BEND, PUSH, STIFF, ROUNDS, STEPS, SETTLED = .0015, 3., .6, 3., 6, 80, .01


class Plan(NamedTuple):
    """The streets as arrays: node positions in metres, then the two nodes, half width and length of each sample."""
    at: np.ndarray
    a: np.ndarray
    b: np.ndarray
    half: np.ndarray
    size: np.ndarray
    links: dict[int, list[tuple[int, float, int]]]


def half_width(tags: dict, one_way: bool) -> float:
    count = lanes(tags, one_way)[0]
    return LANE_M * (count / 2 if count > 1 else .75) + EDGE_M


def clear_sides(edges: list[Edge], ways: dict, xyz: dict, solved: dict, ramps: set[int]) -> int:
    """Move roads that run beside each other at different heights apart until a kerb fits on both, and one-way roads
    at one height until no lane of one lies on the other; returns the samples moved.

    Game lanes are 5.9 m wide, not 3.5 m: on its real axis a ramp still lies on the lanes of its avenue where it already
    climbs or dives. `solved` holds the heights the last solve gave. The ramp gives way most, then its avenue, and every
    other road beside them keeps its distance. The shift grows from where the two part and fades out along each road."""
    ids = sorted(xyz)
    index = {n: i for i, n in enumerate(ids)}
    y = np.array([solved[n][1] for n in ids]) / 100
    plan = drawn(edges, ways, index, np.array([xyz[n][::2] for n in ids]) / 100)
    road, place = roads(plan)
    heading = (plan.at[plan.b] - plan.at[plan.a]) / np.maximum(plan.size, 1e-6)[:, None]

    def pairs(reach: float, todo: np.ndarray) -> tuple[np.ndarray, ...]:
        """Samples of two roads side by side with no headroom between them, the distance and the height from one to the other."""
        e, f, k, far = beside(plan, reach, todo)
        rise = np.abs((y[plan.a[e]] + y[plan.b[e]]) / 2 - y[plan.a[f]] * (1 - k) - y[plan.b[f]] * k)
        other = (road[e] != road[f]) | (np.abs(place[e] - place[f]) > SAME_ROAD_M)
        keep = other & (rise < HEADROOM_M) & (np.abs((heading[e] * heading[f]).sum(1)) > PARALLEL)
        return e[keep], f[keep], far[keep], rise[keep]
    e, f, far, rise = pairs(CLEAR_M + SPARE_M, np.arange(len(edges)))
    # Two carriageways at one height need no kerb between them, only lanes of their own. A ramp merges into its avenue.
    one_way, split, ramp = np.array([edge.one_way for edge in edges]), rise > LEVEL_M, np.isin(ids, list(ramps))
    plain, turn = one_way & ~ramp[plan.a] & ~ramp[plan.b], (heading[e] * heading[f]).sum(1)
    twins = one_way[e] & one_way[f] & (turn < -TWIN) | plain[e] & plain[f] & (turn > TWIN)
    twins &= ~split & (far < plan.half[e] + plan.half[f])
    e, f, far, gap = (side[split | twins] for side in (e, f, far, np.where(split, CLEAR_M + SPARE_M, 0.)))
    if not len(e):
        return 0
    aim = np.minimum(plan.half[e] + plan.half[f] + gap, far + TAPER * parted(plan, e, f) / 2)
    live = np.zeros(len(ids), bool)
    live[list(along(np.concatenate([plan.a[e], plan.b[e], plan.a[f], plan.b[f]]).tolist(), plan.links, SPREAD_M))] = True
    live[[index[n] for n in PORTALS]] = False
    g, h, held, _ = pairs(CLEAR_M + GUARD_M, np.flatnonzero(live[plan.a] | live[plan.b]))
    aim = np.concatenate([aim, np.minimum(held, plan.half[g] + plan.half[h] + CLEAR_M)])
    stiff = np.where(ramp, 1., STIFF)
    shift = settle(plan, live, stiff, np.concatenate([e, g]), np.concatenate([f, h]), aim)
    moved = np.flatnonzero(np.hypot(*shift.T) > .005)
    for i, (dx, dz) in zip(moved.tolist(), np.round(shift[moved] * 100).astype(int).tolist()):
        x, high, z = xyz[ids[i]]
        xyz[ids[i]] = (x + dx, high, z + dz)
    return len(moved)


def drawn(edges: list[Edge], ways: dict, index: dict[int, int], at: np.ndarray) -> Plan:
    a, b = (np.array([index[n] for n in side]) for side in zip(*((e.a, e.b) for e in edges)))
    size = np.hypot(*(at[b] - at[a]).T)
    links = defaultdict(list)
    for i, (m, n, length) in enumerate(zip(a.tolist(), b.tolist(), size.tolist())):
        links[m].append((n, length, i))
        links[n].append((m, length, i))
    return Plan(at, a, b, np.array([half_width(ways[e.way]['tags'], e.one_way) for e in edges]), size, links)


def roads(plan: Plan) -> tuple[np.ndarray, np.ndarray]:
    """The road between two junctions each sample belongs to, and its place along it."""
    road, place, size = np.full(len(plan.a), -1), np.zeros(len(plan.a)), plan.size.tolist()
    for first, ends in enumerate(zip(plan.a.tolist(), plan.b.tolist())):
        if road[first] >= 0:
            continue
        road[first] = first
        for node, way in zip(ends, (-1, 1)):
            sample, run = first, 0.
            while len(arms := plan.links[node]) == 2:
                node, length, onward = arms[arms[0][2] == sample]
                if road[onward] >= 0:
                    break
                run += (size[sample] + length) / 2
                road[onward], place[onward], sample = first, way * run, onward
    return road, place


def nearby(plan: Plan, reach: np.ndarray, todo: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Every sample in `todo` with each sample whose middle is within both their reaches, but for those that share a node."""
    a, b, middle = plan.a, plan.b, (plan.at[plan.a] + plan.at[plan.b]) / 2
    cell = np.floor(middle / CELL_M).astype(int) @ (100000, 1)
    order = np.argsort(cell, kind='stable')
    found = []
    for step in (i * 100000 + j for i in (-1, 0, 1) for j in (-1, 0, 1)):
        low, high = (np.searchsorted(cell[order], cell[todo] + step, side) for side in ('left', 'right'))
        count = high - low
        e = np.repeat(todo, count)
        f = order[np.repeat(low - np.cumsum(count) + count, count) + np.arange(len(e))]
        close = np.abs(middle[f] - middle[e]).max(1) < reach[e] + reach[f]
        e, f = e[close], f[close]
        apart = (a[e] != a[f]) & (a[e] != b[f]) & (b[e] != a[f]) & (b[e] != b[f])
        found.append((e[apart], f[apart]))
    e, f = (np.concatenate(side) for side in zip(*found))
    return e, f


def beside(plan: Plan, reach: float, todo: np.ndarray) -> tuple[np.ndarray, ...]:
    """The samples that pass beside the middle of each other with their edges within reach: both, the place on the second, the distance."""
    e, f = nearby(plan, plan.half + reach / 2 + 3, todo)
    ahead, rest = plan.at[plan.b[f]] - plan.at[plan.a[f]], (plan.at[plan.a[e]] + plan.at[plan.b[e]]) / 2 - plan.at[plan.a[f]]
    k = (rest * ahead).sum(1) / np.maximum((ahead * ahead).sum(1), 1e-9)
    far = np.hypot(*(rest - k[:, None] * ahead).T)
    keep = (k > -.05) & (k < 1.05) & (far < plan.half[e] + plan.half[f] + reach)
    return e[keep], f[keep], k[keep], far[keep]


def along(starts: list[int], links: dict, limit: float) -> dict[int, float]:
    best = {n: 0. for n in starts}
    queue = [(0., n) for n in best]
    heapify(queue)
    while queue:
        run, n = heappop(queue)
        if run > best[n]:
            continue
        for m, length, _ in links[n]:
            if run + length < min(limit, best.get(m, math.inf)):
                best[m] = run + length
                heappush(queue, (run + length, m))
    return best


def parted(plan: Plan, e: np.ndarray, f: np.ndarray) -> np.ndarray:
    """The way along the roads from one sample to the other, through the junction or the crossing in plan where they meet."""
    at, a, b = plan.at, plan.a, plan.b
    c, d = nearby(plan, plan.size / 2 + .01, np.arange(len(a)))
    cross = lambda u, v: u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]
    r, s, w = at[b[c]] - at[a[c]], at[b[d]] - at[a[d]], at[a[d]] - at[a[c]]
    turn = cross(r, s)
    turn[turn == 0] = math.inf
    t, u = cross(w, s) / turn, cross(w, r) / turn
    met = (t >= 0) & (t <= 1) & (u >= 0) & (u <= 1)
    links = defaultdict(list, {n: list(arms) for n, arms in plan.links.items()})
    for i, j in zip(c[met].tolist(), d[met].tolist()):
        for m in (a[i], b[i]):
            links[m] += [(n, (plan.size[i] + plan.size[j]) / 2, -1) for n in (a[j], b[j])]
    reach = {i: along([a[i], b[i]], links, MEET_M) for i in np.unique(e).tolist()}
    return np.array([min(reach[i].get(m, math.inf), reach[i].get(n, math.inf)) for i, m, n in zip(e.tolist(), a[f].tolist(), b[f].tolist())])


def settle(plan: Plan, live: np.ndarray, stiff: np.ndarray, e: np.ndarray, f: np.ndarray, aim: np.ndarray) -> np.ndarray:
    """The smallest smooth shift of the live nodes that leaves each pair of samples as far apart as `aim`, on the side they are."""
    todo = np.flatnonzero(live[plan.a] | live[plan.b])
    nodes, at = np.unique(np.concatenate([side[part] for part in (todo, e, f) for side in (plan.a, plan.b)]), return_inverse=True)
    s, t, ea, eb, fa, fb = np.split(at, np.cumsum([len(todo), len(todo), len(e), len(e), len(f)]))
    p, free, give, count = plan.at[nodes], live[nodes][:, None].astype(float), stiff[nodes], len(nodes)
    sums = lambda at, value: np.bincount(at, value, count)
    add = lambda at, v: np.column_stack([sums(at, v[:, 0]), sums(at, v[:, 1])])
    length = np.maximum(plan.size[todo], 1.)
    tie, fade = 10 / length * (give[s] + give[t]) / 2, FADE * give * (sums(s, length) + sums(t, length)) / 2
    bends = [(n, *(arm[0] for arm in arms), *(10 / max(arm[1], 5.) for arm in arms)) for n, arms in plan.links.items() if len(arms) == 2 and live[n]]
    mid, one, two, u, v = (np.array(side) for side in zip(*bends))
    mid, one, two = (np.searchsorted(nodes, side) for side in (mid, one, two))
    curve = BEND * give[mid]
    middle, ahead = (p[ea] + p[eb]) / 2 - p[fa], p[fb] - p[fa]
    side = np.sign(ahead[:, 0] * middle[:, 1] - ahead[:, 1] * middle[:, 0])
    weight, shift = PUSH * np.minimum(plan.size[e], 10.), np.zeros_like(p)
    for _ in range(ROUNDS):
        x = p + shift
        middle, ahead = (x[ea] + x[eb]) / 2 - x[fa], x[fb] - x[fa]
        long = np.maximum(np.hypot(*ahead.T), 1e-6)
        away = ahead[:, ::-1] * (-1, 1) * (side / long)[:, None]
        short = aim - (middle * away).sum(1)
        on = short > 0
        k, w, out = np.clip((middle * ahead).sum(1) / long ** 2, -.5, 1.5)[on], weight[on], away[on]
        ends = [(ea[on], .5 + 0 * k), (eb[on], .5 + 0 * k), (fa[on], k - 1), (fb[on], -k)]
        apart = lambda v: sum(part * (v[n] * out).sum(1) for n, part in ends)
        press = lambda g: sum(add(n, (part * g * w)[:, None] * out) for n, part in ends)

        def push(d: np.ndarray) -> np.ndarray:
            slope = tie[:, None] * (d[s] - d[t])
            turn = curve[:, None] * (u[:, None] * (d[one] - d[mid]) + v[:, None] * (d[two] - d[mid]))
            bent = add(one, u[:, None] * turn) + add(two, v[:, None] * turn) - add(mid, (u + v)[:, None] * turn)
            return free * (fade[:, None] * d + add(s, slope) - add(t, slope) + bent + press(apart(d)))
        own = fade + sums(s, tie) + sums(t, tie) + sums(one, curve * u ** 2) + sums(two, curve * v ** 2) + sums(mid, curve * (u + v) ** 2)
        own = np.maximum(own, FADE)[:, None] + sum(add(n, (part ** 2 * w)[:, None] * out ** 2) for n, part in ends)
        # Conjugate gradients on fade + smooth + push apart.
        rest = free * press(short[on] + apart(shift)) - push(shift)
        way = rest / own
        left = (rest * way).sum()
        for _ in range(STEPS):
            if left < SETTLED:
                break
            step = push(way)
            gain = left / (way * step).sum()
            shift, rest = shift + gain * way, rest - gain * step
            way, left = rest / own + (rest * rest / own).sum() / left * way, (rest * rest / own).sum()
    whole = np.zeros_like(plan.at)
    whole[nodes] = shift
    return whole
