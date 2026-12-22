import numpy as np

STEP = 2.0
RAY = .25
WALL_GAP = .3


def closed_frame(xy, start, step=STEP):
    """Resample a closed chain every `step` metres from the projection of `start`; left normals."""
    chain = np.r_[0, np.cumsum(np.linalg.norm(np.diff(xy, axis=0), axis=1))]
    length = chain[-1]
    dense = np.linspace(0, length, int(length * 4) + 1)
    pts = np.column_stack([np.interp(dense, chain, c) for c in xy.T])
    origin = dense[np.argmin(np.linalg.norm(pts - start, axis=1))]
    count = round(length / step)
    s = (origin + np.arange(count) * length / count) % length
    p = np.column_stack([np.interp(s, chain, c) for c in xy.T])
    p = fair_axis(p, True)
    t, n = frame(p, True)
    return length, origin, p, t, n


def open_frame(xy, step=STEP):
    chain = np.r_[0, np.cumsum(np.linalg.norm(np.diff(xy, axis=0), axis=1))]
    s = np.linspace(0, chain[-1], round(chain[-1] / step) + 1)
    p = np.column_stack([np.interp(s, chain, c) for c in xy.T])
    p = fair_axis(p, False)
    t, n = frame(p, False)
    return s, p, t, n


def frame(p, closed):
    t = np.roll(p, -1, 0) - np.roll(p, 1, 0) if closed else np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    return t, np.column_stack([-t[:, 1], t[:, 0]])


def ease(s):
    s = np.clip(s, 0, 1)
    return s * s * (3 - 2 * s)


def pinned(count, closed, reach=24):
    k = np.arange(count)
    return ease(np.minimum(k, count - k - int(not closed)) / reach)


def fair_axis(p, closed):
    smooth = np.column_stack([gauss(v - v[0], 4, closed) + v[0] for v in p.T])
    low = np.column_stack([gauss(v - v[0], 4, closed) + v[0] for v in smooth.T])
    return p + pinned(len(p), closed, reach=12)[:, None] * (2 * smooth - low - p)


def circular(values, window, reduce, closed):
    half = window // 2
    padded = np.r_[values[-half:], values, values[:half]] if closed else np.pad(values, half, mode='edge')
    return reduce(np.lib.stride_tricks.sliding_window_view(padded, window), axis=-1)


def gauss(values, sigma, closed=True):
    k = np.arange(-3 * sigma, 3 * sigma + 1)
    kernel = np.exp(-.5 * (k / sigma) ** 2)
    return circular(values, len(k), lambda w, axis: w @ (kernel / kernel.sum()), closed)


def robust(values, closed=True, window=11, tolerance=1.2, sigma=2):
    """Drop samples that leave the local median by more than `tolerance` (tree shade, tyre marks), then smooth."""
    median = circular(values, window, np.median, closed)
    keep = np.abs(values - median) <= tolerance
    idx = np.arange(len(values))
    period = len(values) if closed else None
    fixed = np.interp(idx, idx[keep], values[keep], period=period)
    return gauss(fixed, sigma, closed)


def scan_side(raster, masks, p, n, sign, reach=20):
    """Edge of the dark race asphalt and kerb width just beyond it, along each normal."""
    d = np.arange(0, reach, RAY)
    q = p[:, None, :] + sign * n[:, None, :] * d[None, :, None]
    row, col = raster.index(q)
    off_track = ~masks['track'][row, col]
    kerb = masks['kerb'][row, col]
    run = np.lib.stride_tricks.sliding_window_view(off_track, 4, axis=1).all(-1)
    first = np.where(run.any(1), run.argmax(1), len(d) - 1)
    edge = d[first]
    reach_cells = round(2 / RAY)
    kerb = np.pad(kerb, ((0, 0), (0, reach_cells)))
    band = np.stack([kerb[i, f:f + reach_cells] for i, f in enumerate(first)])
    kerb_width = np.where(band.mean(1) > .3, band.sum(1) * RAY, 0)
    return edge, kerb_width


def fit_edges(raster, masks, p, n, closed):
    left, _ = scan_side(raster, masks, p, n, 1)
    right, _ = scan_side(raster, masks, p, n, -1)
    minimum, maximum, margin, shift = (9, 17.5, 4.3, 3.5) if closed else (4.7, 6.5, 2.3, 2.65)
    left, right = [robust(v, closed, window=21, tolerance=1.35, sigma=4) for v in (left, right)]
    width = gauss(np.clip(left + right, minimum, maximum), 4, closed)
    middle = np.clip((left - right) / 2, -shift, shift)
    if closed:
        middle = np.sign(middle) * np.maximum(np.abs(middle) - (width / 2 - margin), 0)
    shift_by = gauss(middle, 7, closed) * pinned(len(p), closed)
    centre = p + n * shift_by[:, None]
    half = width / 2
    offset = gauss(np.clip((left - right) / 2 - shift_by, -half + margin, half - margin), 3, closed)
    return centre, half + offset, half - offset


def locate_samples(points, p, n, left, right, closed):
    q = np.roll(p, -1, axis=0) if closed else p[1:]
    prev = p if closed else p[:-1]
    run = q - prev
    length2 = np.einsum('ij,ij->i', run, run)
    out = []
    for point in points:
        along = np.clip(np.einsum('ij,ij->i', point - prev, run) / length2, 0, 1)
        delta = point - prev - run * along[:, None]
        i = int(np.argmin(np.einsum('ij,ij->i', delta, delta)))
        j = (i + 1) % len(p)
        f = along[i]
        lateral = np.dot(delta[i], n[i] + f * (n[j] - n[i]))
        edge = left if lateral >= 0 else right
        outside = np.linalg.norm(delta[i]) - (edge[i] + f * (edge[j] - edge[i]))
        out.append((i, f, lateral, outside))
    return np.array(out).T


def spans(flags, min_len=3, closed=True):
    """[from, to) index runs where flags hold; a closed loop may wrap (to < from)."""
    f = flags.astype(int)
    if closed and f.all():
        return [(0, len(f))]
    shift = int(np.argmin(f)) if closed else 0
    g = np.roll(f, -shift)
    edges = np.flatnonzero(np.diff(np.r_[0, g, 0]))
    out = []
    for a, b in zip(edges[::2], edges[1::2]):
        if b - a >= min_len:
            out.append(((a + shift) % len(f), (b + shift) % len(f) or len(f)))
    return out


def sample_ground(raster, q, radius=1):
    row, col = raster.index(q)
    stack = []
    for dy in range(-radius, radius + 1):
        for dx in range(-radius, radius + 1):
            stack.append(raster.ground[np.clip(row + dy, 0, raster.rows - 1), np.clip(col + dx, 0, raster.cols - 1)])
    return np.nanmedian(np.stack(stack), axis=0)


def walls(raster, p, n, edge, sign, closed, reach=60):
    """First solid object beyond the asphalt edge (0.45-6 m tall, not a tree), cleaned into continuous runs."""
    solid = (raster.height > .45) & (raster.height < 6) & (raster.top_class != 5)
    d = np.arange(0, reach, RAY)
    q = p[:, None, :] + sign * n[:, None, :] * (edge[:, None] + d[None, :])[..., None]
    row, col = raster.index(q)
    hit = np.lib.stride_tricks.sliding_window_view(solid[row, col], 2, axis=1).all(-1)
    first = hit.argmax(1)
    offset = np.where(hit.any(1), edge + d[first], np.nan)
    height = np.where(hit.any(1), raster.height[row[np.arange(len(p)), first], col[np.arange(len(p)), first]], np.nan)
    found = np.isfinite(offset)
    median = circular(np.where(found, offset, np.inf), 7, np.median, closed)
    found &= np.abs(offset - median) < 1.5
    found = circular(found.astype(float), 3, np.max, closed) > 0
    found &= circular(found.astype(float), 3, np.min, closed) > 0
    out = np.full(len(p), np.nan)
    for a, b in spans(found, min_len=5, closed=closed):
        idx = np.arange(a, b if b > a else b + len(p)) % len(p)
        known = np.isfinite(offset[idx]) & (np.abs(offset[idx] - median[idx]) < 1.5)
        if known.sum() < 3:
            continue
        k = np.arange(len(idx))
        line = np.interp(k, k[known], offset[idx][known])
        if len(line) > 11:
            line = robust(line, closed=False, window=11, tolerance=.6, sigma=3)
        out[idx] = np.maximum(line, edge[idx] + WALL_GAP)
    return out, np.clip(np.nan_to_num(height, nan=1), .8, 3)
