import warnings

import numpy as np

# Surface classes shared with the client (`interlagos-pack.ts`).
NONE, ASPHALT, PAVED, RUNOFF, PAINT, KERB, GRASS, SOIL, TREE, BUILDING, WATER = range(11)


class Raster:
    """One cached LiDAR grid from lidar.py: north-up rows, `cell` metres, origin at the north-west corner."""

    def __init__(self, path):
        data = np.load(path)
        self.x, self.y, self.cell = float(data['x']), float(data['y']), float(data['cell'])
        self.ground, self.top, self.top_class = data['ground'], data['top'], data['topClass']
        self.rgb, self.intensity = data['rgb'].astype(float) / 255, data['intensity']
        self.rows, self.cols = self.ground.shape
        high, low = self.rgb.max(-1), self.rgb.min(-1)
        self.value = high
        self.saturation = np.where(high > 0, (high - low) / np.maximum(high, 1e-6), 0)
        r, g, b = self.rgb[..., 0], self.rgb[..., 1], self.rgb[..., 2]
        self.hue = np.degrees(np.arctan2(np.sqrt(3) * (g - b), 2 * r - g - b)) % 360
        # Large roofs leave no ground returns beneath them; measure heights against a filled 4 m ground.
        factor = max(1, round(4 / self.cell))
        coarse = fill_holes(downsample(self.ground, factor), passes=40)
        filled = np.repeat(np.repeat(coarse, factor, 0), factor, 1)
        filled = np.pad(filled, ((0, max(0, self.rows - filled.shape[0])), (0, max(0, self.cols - filled.shape[1]))), mode='edge')
        self.height = self.top - np.where(np.isfinite(self.ground), self.ground, filled[:self.rows, :self.cols])

    def index(self, p):
        p = np.asarray(p)
        row = np.clip(((self.y - p[..., 1]) / self.cell).astype(int), 0, self.rows - 1)
        col = np.clip(((p[..., 0] - self.x) / self.cell).astype(int), 0, self.cols - 1)
        return row, col

    def masks(self):
        """Per-cell surface tests tuned on the 2017 survey colours (race asphalt 8-16, pit-exit asphalt up to 28)."""
        i, s, h, v = self.intensity, self.saturation, self.hue, self.value
        track = (i < 28) & (s < .3)
        runoff = (h > 150) & (h < 205) & (s > .18)
        paint = (h > 120) & (h <= 150) & (s > .3) & (v > .5)
        kerb = ((s > .33) & (((h > 35) & (h < 150)) | (h < 20) | (h > 335))) | ((v > .78) & (s < .15))
        return dict(track=track, runoff=runoff, paint=paint, kerb=kerb,
                    paved=track | runoff | paint | ((i < 30) & (s < .3)),
                    grass=(h > 45) & (h < 130) & (s > .12) & (i > 28),
                    soil=(h >= 15) & (h <= 45) & (s > .12) & (i > 28),
                    wall=(self.height > .45) & (self.height < 5) & (self.top_class != 5))

    def surface(self):
        m = self.masks()
        out = np.full(self.ground.shape, GRASS, np.uint8)
        out[self.top_class == 0] = NONE
        # Dull and dry lawns are grass too: only neutral colours read as concrete, only strong red-brown as bare earth.
        out[m['soil'] & (self.saturation > .25)] = SOIL
        out[(self.saturation < .08) & (self.intensity >= 19)] = PAVED
        out[m['track']] = ASPHALT
        out[m['runoff']] = RUNOFF
        out[m['paint']] = PAINT
        out[(self.top_class == 5) & (self.height > 2)] = TREE
        out[(self.top_class == 6) & (self.height > 2)] = BUILDING
        return out


def box3(grid):
    """3x3 neighbour sum; np.roll would wrap the far edge in and raise spikes on the border."""
    padded = np.pad(grid, 1)
    rows, cols = grid.shape
    return sum(padded[dy:dy + rows, dx:dx + cols] for dy in range(3) for dx in range(3))


def spikes(grid, limit=6.):
    """Cells further than limit from their 7x7 median: data spikes, never real relief at 2-8 m cells."""
    padded = np.pad(grid, 3, mode='edge')
    rows, cols = grid.shape
    median = np.median(np.stack([padded[dy:dy + rows, dx:dx + cols] for dy in range(7) for dx in range(7)]), 0)
    return np.abs(grid - median) > limit


def fill_holes(grid, passes=12):
    """Normalized convolution: spread known heights into gaps under buildings and trees."""
    known = np.isfinite(grid)
    value, weight = np.where(known, grid, 0.), known.astype(float)
    out = grid.copy()
    for _ in range(passes):
        if np.isfinite(out).all():
            break
        value, weight = box3(value), box3(weight)
        gap = ~np.isfinite(out) & (weight > 0)
        out[gap] = value[gap] / weight[gap]
        value, weight = np.where(np.isfinite(out), out, 0.), np.isfinite(out).astype(float)
    assert np.isfinite(out).all(), 'terrain gap too wide to fill'
    return out


def downsample(grid, factor, reduce=np.nanmedian):
    rows, cols = grid.shape[0] // factor, grid.shape[1] // factor
    blocks = grid[:rows * factor, :cols * factor].reshape(rows, factor, cols, factor).swapaxes(1, 2)
    with warnings.catch_warnings():
        warnings.simplefilter('ignore', RuntimeWarning)
        return reduce(blocks.reshape(rows, cols, -1), axis=-1)


def majority(classes, size=3):
    """Mode filter that removes single-cell speckle from the surface map."""
    pad = size // 2
    padded = np.pad(classes, pad, mode='edge')
    counts = np.zeros((11, *classes.shape), np.uint8)
    for dy in range(size):
        for dx in range(size):
            window = padded[dy:dy + classes.shape[0], dx:dx + classes.shape[1]]
            for k in range(11):
                counts[k] += window == k
    return counts.argmax(0).astype(np.uint8)
