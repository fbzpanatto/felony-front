import math
from collections import defaultdict

import numpy as np

from level_assignment import stacked
from level_spacing import half_width
from network import PORTAL, Edge
from osm_tags import layer

PARALLEL, FULL_M, MAX_STEP_M, FADE, ROUNDS = .8, 2., 9., .01, 400


def level_sides(edges: list[Edge], ways: dict, xyz: dict) -> int:
    """Bring ground streets whose pavements overlap side by side to one height; returns the samples moved over 0.3 m.

    Real carriageways a few metres apart on a slope overlap at game lane widths, each at its own height, and the client
    bends the shared asphalt from one to the other. Both give way: least squares on the height change, spread along each
    street so it fades over about 100 m instead of leaving a step."""
    tags = lambda e: ways[e.way]['tags'] if e.way in ways else {}
    street = [e for e in edges if not layer(tags(e))]
    half = {e: half_width(tags(e), e.one_way) for e in street}
    index = {n: k for k, n in enumerate(sorted({n for e in street for n in (e.a, e.b)}))}
    flat = {n: (xyz[n][0] / 100, xyz[n][2] / 100) for n in index}
    pull = []
    for e, others in stacked(street, street, half, xyz).items():
        (x, z), (u, w) = flat[e.a], flat[e.b]
        for f, dy, _ in others:
            (p, r), (q, v) = flat[f.a], flat[f.b]
            along = math.hypot(u - x, w - z) * math.hypot(q - p, v - r)
            if abs(dy) > MAX_STEP_M or not along or abs((u - x) * (q - p) + (w - z) * (v - r)) < PARALLEL * along:
                continue
            k = min(1., max(0., (((x + u) / 2 - p) * (q - p) + ((z + w) / 2 - r) * (v - r)) / math.hypot(q - p, v - r) ** 2))
            gap = math.hypot(p + k * (q - p) - (x + u) / 2, r + k * (v - r) - (z + w) / 2)
            pull.append((index[e.a], index[e.b], index[f.a], index[f.b], k, dy, min(1., (half[e] + half[f] - gap) / FULL_M)))
    if not pull:
        return 0
    a, b, c, d = (np.array([p[i] for p in pull]) for i in range(4))
    k, dy, weight = (np.array([p[i] for p in pull]) for i in (4, 5, 6))
    s, t = (np.array([index[n] for n in side]) for side in zip(*((e.a, e.b) for e in street)))
    tie = np.array([10 / max(math.dist(flat[e.a], flat[e.b]), 1.) for e in street])
    held = np.ones(len(index))
    held[index[PORTAL]] = 0 if PORTAL in index else 1
    add = lambda at, value: np.bincount(at, value, len(index))
    spread = lambda g: add(a, g / 2) + add(b, g / 2) - add(c, g * (1 - k)) - add(d, g * k)

    def push(h: np.ndarray) -> np.ndarray:
        slope = tie * (h[s] - h[t])
        return held * (FADE * h + add(s, slope) - add(t, slope) + spread(weight * ((h[a] + h[b]) / 2 - h[c] * (1 - k) - h[d] * k)))
    # Conjugate gradients on fade + smooth + pull.
    h = np.zeros(len(index))
    rest = held * -spread(weight * dy)
    way, size = rest.copy(), rest @ rest
    for _ in range(ROUNDS):
        if size < 1e-6:
            break
        step = push(way)
        gain = size / (way @ step)
        h, rest = h + gain * way, rest - gain * step
        way, size = rest + (rest @ rest) / size * way, rest @ rest
    for n, i in index.items():
        x, y, z = xyz[n]
        xyz[n] = (x, round(y + h[i] * 100), z)
    return int((np.abs(h) > .3).sum())
