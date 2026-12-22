"""Continuous track barriers: the LiDAR barrier line where it is seen, a fair curve between, open only where the pit lane joins."""
import warnings

import numpy as np

import track_scan as ts

MIN_GAP, MAX_GAP = 2., 34.
WINDOW = 31
TOLERANCE = 3.
SIGMA = 8
SLOPE = .3
FOLD = .62
PIT_MARGIN = .95


def first_solid(raster, p, n, edge, sign, reach=MAX_GAP + 5):
    solid = (raster.height > .45) & (raster.height < 6) & (raster.top_class != 5)
    d = np.arange(0, reach, ts.RAY)
    q = p[:, None, :] + sign * n[:, None, :] * (edge[:, None] + d[None, :])[..., None]
    row, col = raster.index(q)
    hit = np.lib.stride_tricks.sliding_window_view(solid[row, col], 2, axis=1).all(-1)
    gap = np.where(hit.any(1), d[hit.argmax(1)], np.nan)
    return np.where((gap >= 1.5) & (gap <= MAX_GAP), gap, np.nan)


def circular_nanmedian(values, window):
    half = window // 2
    wrapped = np.r_[values[-half:], values, values[:half]]
    view = np.lib.stride_tricks.sliding_window_view(wrapped, window)
    with warnings.catch_warnings():
        warnings.simplefilter('ignore', RuntimeWarning)
        return np.nanmedian(view, axis=1)


def fair(gap):
    """Reject stray hits against the local median, bridge the holes around the loop, smooth, and limit how fast the line closes in."""
    median = circular_nanmedian(gap, WINDOW)
    keep = np.isfinite(gap) & (np.abs(gap - median) < TOLERANCE)
    k = np.arange(len(gap))
    known = k[keep]
    line = np.interp(k, np.r_[known - len(gap), known, known + len(gap)], np.tile(gap[keep], 3))
    return ts.gauss(limit_slope(np.maximum(line, MIN_GAP)), SIGMA), keep.mean()


def limit_slope(line):
    line = line.copy()
    for _ in range(2):
        for i in range(1, 2 * len(line)):
            line[i % len(line)] = min(line[i % len(line)], line[(i - 1) % len(line)] + SLOPE)
        for i in range(2 * len(line) - 2, -1, -1):
            line[i % len(line)] = min(line[i % len(line)], line[(i + 1) % len(line)] + SLOPE)
    return line


def inner_limit(p, n, sign, step):
    """Largest offset on the inside of a bend before the offset line folds back on itself."""
    t = np.roll(p, -1, 0) - np.roll(p, 1, 0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    bend = np.einsum('ij,ij->i', (np.roll(t, -1, 0) - np.roll(t, 1, 0)) / (2 * step), n)

    with np.errstate(divide='ignore'):
        limit = np.where(sign * bend > 0, FOLD / np.abs(bend), np.inf)
    return ts.circular(limit, 21, np.min, True)


def bank_limit(p, n, sign, step):
    """Keep walls clear of the terrain divide between Bico de Pato and Subida dos Boxes."""
    limit = np.full(len(p), np.inf)
    k = np.arange(len(p))
    for i, point in enumerate(p):
        delta = p - point
        along = np.minimum(abs(k - i), len(p) - abs(k - i)) * step
        projected = delta @ (sign * n[i])
        candidates = (along > 160) & (projected > 0)
        distance2 = np.einsum('ij,ij->i', delta, delta)
        divide = distance2[candidates] / (2 * projected[candidates])
        limit[i] = divide.min(initial=np.inf) - 6
    return limit


def cross(a, b):
    return a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]


def ray_offset(p, n, q):
    base, run = q[:-1], np.diff(q, axis=0)
    out = []
    for point, normal in zip(p, n):
        delta = base - point
        denom = cross(normal, run)
        with np.errstate(divide='ignore', invalid='ignore'):
            t, f = cross(delta, run) / denom, cross(delta, normal) / denom
        out.append(np.min(t[(f >= 0) & (f <= 1) & (t >= 0)], initial=np.inf))
    return np.array(out)


def pit_limit(p, n, sign, pit):
    pp, pn, pl, pr = pit
    return np.minimum(ray_offset(p, sign * n, pp + pn * pl[:, None]),
                      ray_offset(p, sign * n, pp - pn * pr[:, None]))


def join_openings(occupied, joins, step):
    entry, exit = (round(join / step) for join in joins)
    k = np.arange(len(occupied))
    from_entry = (k - entry) % len(k)
    to_exit = (exit - k) % len(k)
    openings = np.zeros(len(k), bool)
    for d in (from_entry, to_exit):
        candidates = occupied & (d * step < 240)
        end = d[candidates].max(initial=0)
        openings |= (d <= end + 4) | (d >= len(k) - 5)
    return openings


def barriers(raster, p, n, edge, kerb, sign, pit, joins, step):
    gap, seen = fair(first_solid(raster, p, n, edge, sign))
    floor = edge + np.maximum(1.45, kerb + .8)
    pit_edge = pit_limit(p, n, sign, pit)
    pit_cap = ts.circular(pit_edge, 11, np.min, True) - PIT_MARGIN - .45
    cap = np.minimum(inner_limit(p, n, sign, step), pit_cap)
    cap = np.minimum(cap, bank_limit(p, n, sign, step))
    goal = np.maximum(np.minimum(edge + gap, cap), floor)
    line = np.maximum(ts.gauss(limit_slope(goal), 5), floor)
    q = p + sign * n * line[:, None]
    edge_mid = (q + np.roll(q, -1, axis=0)) / 2
    gap = ts.locate_samples(q, *pit, False)[-1]
    gap_next = ts.locate_samples(edge_mid, *pit, False)[-1]
    danger = (gap < PIT_MARGIN) | (gap_next < PIT_MARGIN) | (np.roll(gap_next, 1) < PIT_MARGIN)
    opening = ts.circular(danger, 7, np.max, True)
    if sign > 0:
        opening |= join_openings(opening | (pit_edge < floor + PIT_MARGIN), joins, step)
    for a, b in ts.spans(~opening, min_len=1):
        idx = np.arange(a, b if b > a else b + len(p)) % len(p)
        if len(idx) < 12:
            opening[idx] = True
    return np.where(opening, np.nan, line), seen


def folds(p, n, offset, sign):
    """Barrier segments that run backwards against the track: a folded line."""
    q = p + sign * n * np.nan_to_num(offset)[:, None]
    run = np.roll(q, -1, 0) - q
    ahead = np.einsum('ij,ij->i', run, np.roll(p, -1, 0) - p)
    valid = np.isfinite(offset) & np.isfinite(np.roll(offset, -1))
    return int((valid & (ahead <= 0)).sum())


def fold_report(p, n, wall_left, wall_right, left, right):
    out = []
    for offset, sign, edge, name in ((wall_left, 1, left, 'L'), (wall_right, -1, right, 'R')):
        q = p + sign * n * np.nan_to_num(offset)[:, None]
        ahead = np.einsum('ij,ij->i', np.roll(q, -1, 0) - q, np.roll(p, -1, 0) - p)
        for i in np.nonzero(np.isfinite(offset) & np.isfinite(np.roll(offset, -1)) & (ahead <= 0))[0]:
            out.append((name, int(i), round(float(offset[i] - edge[i]), 1), round(float(offset[(i + 1) % len(p)] - offset[i]), 2)))
    return out
