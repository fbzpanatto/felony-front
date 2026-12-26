"""The ground as the game draws it around a lake: dug down to a bed below the lowest point of the shore."""
import numpy as np

# As in town-water.ts: the water below the shore, the bed and the bank from it, and how far the bank reaches.
LEVEL_M, BED_M, BANK_M, SLOPE, SHORE_M, FLAT_M, REACH_M = 1.3, 1.8, 2.8, .42, .6, 5., 22.


def edge(ring: np.ndarray, at: np.ndarray) -> np.ndarray:
    """Distance of each point to the shore, negative in the water."""
    a, b = ring, np.roll(ring, -1, axis=0)
    run, rest = b - a, at[:, None] - a
    t = np.clip((rest * run).sum(2) / np.maximum((run * run).sum(1), 1e-9), 0, 1)
    near = np.hypot(*np.moveaxis(rest - t[..., None] * run, 2, 0)).min(1)
    crossed = (a[:, 1] > at[:, 1, None]) != (b[:, 1] > at[:, 1, None])
    height = np.where(run[:, 1] == 0, 1, run[:, 1])
    left = at[:, 0, None] < a[:, 0] + rest[..., 1] * run[:, 0] / height
    return np.where((crossed & left).sum(1) % 2, -near, near)


def dug(ground, features: list[dict]):
    """`ground` with the lakes dug into it. Rivers mapped as an area run downhill and stay out."""
    rivers = {f['name'] for f in features if f['kind'] == 'river'}
    rings = [np.array(f['p']).reshape(-1, 2) / 100 for f in features if f['kind'] == 'water' and f['name'] not in rivers]
    lakes = [(ring, ground(None, *ring.T).min() - LEVEL_M) for ring in rings]

    def at(dem, x: np.ndarray, z: np.ndarray) -> np.ndarray:
        y, points = ground(dem, x, z), np.stack([x, z], 1)
        for ring, level in lakes:
            near = np.flatnonzero((np.abs(points - (ring.min(0) + ring.max(0)) / 2) < np.ptp(ring, 0) / 2 + REACH_M).all(1))
            if not len(near):
                continue
            gap = edge(ring, points[near])
            fade = np.clip((gap - FLAT_M) / (REACH_M - FLAT_M), 0, 1)
            bank = level + np.clip((gap - SHORE_M) * SLOPE, -BED_M, BANK_M)
            y[near] += np.minimum(bank - y[near], 0) * (1 - fade * fade * (3 - 2 * fade))
        return y
    return at
