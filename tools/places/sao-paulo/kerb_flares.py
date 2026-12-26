"""Where a street runs straight on into a wider one, its kerb opens out towards it over some metres instead of at the junction."""
import math
from collections import defaultdict

import numpy as np
import shapely

STRAIGHT_DEG, STEP_M = 35., .1
# A metre out takes SLOPE metres of street. A pinch between two wide stretches less than PINCH_M long goes altogether.
SLOPE, PINCH_M, REACH_M = 8., 40, 40
# What has to stay between the asphalt of two streets, and how far above or below another one passes clear.
ISLAND_M, CLEAR_M, LAP_M = 3., 5., .1

# A street sample and whether it is travelled backwards: the kerb is on the right.
Side = tuple[int, int]


def flares(strips) -> np.ndarray:
    """How far each section's kerb stands off the edge of its street, on the left and on the right."""
    found = np.zeros((len(strips.at), 2))
    after, steps = continuations(strips)
    before = {there: here for here, there in after.items()}
    seen: set[Side] = set()
    for side in sorted(steps):
        if side in seen:
            continue
        start, met = side, {side}
        while start in before and before[start] not in met:
            start = before[start]
            met.add(start)
        chain = [start]
        while chain[-1] in after and after[chain[-1]] != start:
            chain.append(after[chain[-1]])
        seen.update(chain)
        widen(strips, chain, steps, found)
    index, right = np.nonzero(found > .02)
    limited = np.zeros_like(found)
    limited[index, right] = np.minimum(found[index, right], room(strips, index, right, found))
    return limited


def continuations(strips) -> tuple[dict[Side, Side], dict[Side, float]]:
    """The side its kerb runs straight on along, and how much farther out that one starts wherever there is a step."""
    arms = defaultdict(list)
    for k, ends in enumerate(strips.ends.tolist()):
        for end, node in enumerate(ends):
            tx, tz = strips.at[strips.last[k] if end else strips.first[k], 3:5] * (-1 if end else 1)
            arms[node].append((math.atan2(tz, tx), k, end))
    after, steps = {}, {}
    for around in arms.values():
        if len(around) < 2:
            continue
        around.sort()
        for (angle, k, end), (beyond, m, other) in zip(around, around[1:] + around[:1]):
            if abs(math.degrees((beyond - angle) % (2 * math.pi)) - 180) > STRAIGHT_DEG:
                continue
            here, there = (m, 1 - other), (k, end)
            after[here] = there
            (a, out), (b, out_too) = edge(strips, here, -1), edge(strips, there, 0)
            out = out + out_too
            step = float((b - a) @ out / np.hypot(*out))
            if abs(step) > STEP_M:
                steps[here] = step
    return after, steps


def sections(strips, side: Side) -> np.ndarray:
    found = np.arange(strips.first[side[0]], strips.last[side[0]] + 1)
    return found[::-1] if side[1] else found


def edge(strips, side: Side, end: int) -> tuple[np.ndarray, np.ndarray]:
    """The edge on the right at the start or the end of a side, and the way out from there."""
    x, _, z, tx, tz, r = strips.at[sections(strips, side)[end]]
    out = np.array([-tz, tx]) * (-1 if side[1] else 1)
    return np.array([x, z]) + out * r, out


def widen(strips, chain: list[Side], steps: dict[Side, float], found: np.ndarray) -> None:
    index = [sections(strips, side) for side in chain]
    own, end = [], None
    for side, last, at in zip(chain, [None, *chain], index):
        r = strips.at[at, 5]
        own.append(r if end is None else end + steps.get(last, 0.) + r - r[0])
        end = own[-1][-1]
    right = np.concatenate([np.full(len(at), 1 - side[1]) for side, at in zip(chain, index)])
    index, own = np.concatenate(index), np.concatenate(own)
    run = np.append(0, np.cumsum(np.hypot(*np.diff(strips.at[index][:, [0, 2]], axis=0).T)))
    even = np.arange(0, run[-1] + 1)
    narrow = np.interp(even, run, own)
    around = lambda values, reach: np.lib.stride_tricks.sliding_window_view(np.pad(values, reach, mode='edge'), 2 * reach + 1)
    wide = np.maximum(narrow, around(around(narrow, PINCH_M // 2).max(1), PINCH_M // 2).min(1))
    # An S-curve rather than a ramp: no kink where it starts and ends.
    rise = np.maximum(around(wide, REACH_M) - narrow[:, None], 0)
    t = np.minimum(np.abs(np.arange(-REACH_M, REACH_M + 1)) / np.maximum(rise * SLOPE, 1e-9), 1)
    grown = np.interp(run, even, narrow + (rise * (1 - t * t * (3 - 2 * t))).max(1)) - own
    found[index, right] = np.maximum(found[index, right], grown)


def room(strips, index: np.ndarray, right: np.ndarray, wanted: np.ndarray) -> np.ndarray:
    """How far the kerb can move out at these sections before the land towards the next street gets too narrow.

    Where that street opens out towards this one too, both get their share."""
    grown = wanted[index, right]
    x, y, z, tx, tz, r = strips.at[index].T
    out = np.stack([-tz, tx], 1) * np.where(right, 1, -1)[:, None]
    # Not on the joint of two samples: there a ray slips past both.
    inward = np.isin(index, strips.first) * LAP_M - np.isin(index, strips.last) * LAP_M
    start = np.stack([x + tx * inward, z + tz * inward], 1) + out * (r - LAP_M)[:, None]
    rays = shapely.linestrings(np.stack([start, start + out * (2 * grown + 2 * ISLAND_M)[:, None]], 1))
    ray, quad = strips.tree.query(rays, predicate='intersects')
    level = np.abs(strips.at[strips.quad[quad], 1] - y[ray]) < CLEAR_M
    ray, quad = ray[level], quad[level]
    xy, pair = shapely.get_coordinates(shapely.intersection(rays[ray], strips.shapes[quad]), return_index=True)
    along = ((xy - start[ray[pair]]) * out[ray[pair]]).sum(1)
    near, far = np.full(len(ray), np.inf), np.zeros(len(ray))
    np.minimum.at(near, pair, along)
    np.maximum.at(far, pair, along)
    # The side of the other street that faces this one.
    facing = (strips.at[strips.quad[quad], 3:5] * np.stack([-out[ray, 1], out[ray, 0]], 1)).sum(1) > 0
    theirs = np.maximum(wanted[strips.quad[quad], facing.astype(int)], 0)
    share = grown[ray] / (grown[ray] + theirs)
    order = np.lexsort((near, ray))
    # Where a fork's other arm still covers the edge, the land starts beyond it.
    shore, found = np.zeros(len(index)), np.full(len(index), np.inf)
    for i, a, b, part in zip(*(values[order].tolist() for values in (ray, near, far, share))):
        if a <= shore[i] + LAP_M:
            shore[i] = max(shore[i], b)
        elif found[i] == np.inf:
            found[i] = max(shore[i] + (a - shore[i] - ISLAND_M) * part - LAP_M, 0)
    return found
