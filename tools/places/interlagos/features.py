"""Trees from the LiDAR canopy and OSM buildings with LiDAR heights."""
import numpy as np
from PIL import Image, ImageDraw

TREE_SPACING = 6.
TREE_MIN, TREE_MAX = 3., 30.
STAND_TAGS = ('grandstand',)


def trees(venue, anchor, base, keep_out):
    """Canopy peaks: tree-class cells that are the highest point within TREE_SPACING metres."""
    height = np.where(venue.top_class == 5, venue.height, np.nan)
    radius = int(round(TREE_SPACING / 2 / venue.cell))
    padded = np.pad(np.nan_to_num(height, nan=-1), radius, constant_values=-1)
    rows, cols = height.shape
    peak = np.full(height.shape, -1.)
    for dy in range(2 * radius + 1):
        for dx in range(2 * radius + 1):
            np.maximum(peak, padded[dy:dy + rows, dx:dx + cols], out=peak)
    found = np.isfinite(height) & (height >= TREE_MIN) & (height == peak)
    out = []
    for r, c in np.argwhere(found):
        x, y = venue.x + (c + .5) * venue.cell, venue.y - (r + .5) * venue.cell
        if keep_out(x, y):
            continue
        ground = venue.ground[r, c] if np.isfinite(venue.ground[r, c]) else venue.top[r, c] - height[r, c]
        out.append([round(x - anchor[0], 1), round(anchor[1] - y, 1), round(float(ground) - base, 1),
                    round(float(min(height[r, c], TREE_MAX)), 1)])
    out.sort()
    return out


def buildings(osm, venue, anchor, base, skip):
    """Closed OSM building ways inside the venue raster, height = 90th percentile of the LiDAR roof."""
    out = []
    for way_id in sorted(osm.ways):
        way = osm.ways[way_id]
        tags = way.get('tags', {})
        if way_id in skip or 'building' not in tags or way['nodes'][0] != way['nodes'][-1]:
            continue
        if not all(n in osm.nodes for n in way['nodes']):
            continue
        ring = osm.utm(way['nodes'])
        cells = [((x - venue.x) / venue.cell, (venue.y - y) / venue.cell) for x, y in ring]
        if min(c for c, _ in cells) < 0 or min(r for _, r in cells) < 0 or max(c for c, _ in cells) >= venue.cols \
                or max(r for _, r in cells) >= venue.rows:
            continue
        image = Image.new('1', (venue.cols, venue.rows))
        ImageDraw.Draw(image).polygon(cells, fill=1)
        mask = np.asarray(image)
        roof = mask & np.isfinite(venue.height) & (venue.top_class == 6)
        if roof.sum() < 4:
            continue
        height = float(np.percentile(venue.height[roof], 90))
        if height < 2.5:
            continue
        below = venue.ground[mask]
        below = below[np.isfinite(below)]
        ground = float(np.percentile(below, 10)) if below.size else float(np.median(venue.top[roof] - venue.height[roof]))
        kind = 'stand' if tags.get('building') in STAND_TAGS or tags.get('leisure') == 'stadium' else 'block'
        out.append(dict(osm=way_id, kind=kind, height=round(min(height, 60.), 1), y=round(ground - base, 1),
                        ring=[[round(x - anchor[0], 1), round(anchor[1] - y, 1)] for x, y in ring[:-1]]))
    return out


def footprint_mask(venue, anchor, rings):
    image = Image.new('1', (venue.cols, venue.rows))
    draw = ImageDraw.Draw(image)
    for ring in rings:
        draw.polygon([((anchor[0] + x - venue.x) / venue.cell, (venue.y - anchor[1] + z) / venue.cell) for x, z in ring], fill=1)
    return np.asarray(image)


def components(mask):
    label = np.zeros(mask.shape, np.int32)
    groups = []
    for r, c in zip(*np.nonzero(mask)):
        if label[r, c]:
            continue
        label[r, c] = len(groups) + 1
        stack, cells = [(r, c)], []
        while stack:
            a, b = stack.pop()
            cells.append((a, b))
            for x, y in ((a + 1, b), (a - 1, b), (a, b + 1), (a, b - 1)):
                if 0 <= x < mask.shape[0] and 0 <= y < mask.shape[1] and mask[x, y] and not label[x, y]:
                    label[x, y] = label[r, c]
                    stack.append((x, y))
        groups.append(np.array(cells))
    return groups


def lidar_blocks(venue, anchor, base, covered, near_track, min_cells=200):
    """Roofs missing from OSM as oriented rectangles (interpreted): long ones beside the track become stands."""
    roofs = (venue.top_class == 6) & (venue.height > 3) & ~covered
    out = []
    for cells in components(roofs):
        if len(cells) < min_cells:
            continue
        x = venue.x + (cells[:, 1] + .5) * venue.cell - anchor[0]
        z = anchor[1] - (venue.y - (cells[:, 0] + .5) * venue.cell)
        cx, cz = x.mean(), z.mean()
        u, _, vt = np.linalg.svd(np.column_stack([x - cx, z - cz]), full_matrices=False)
        a, b = vt[0], vt[1]
        pa, pb = (x - cx) * a[0] + (z - cz) * a[1], (x - cx) * b[0] + (z - cz) * b[1]
        lo_a, hi_a, lo_b, hi_b = np.percentile(pa, 2), np.percentile(pa, 98), np.percentile(pb, 2), np.percentile(pb, 98)
        length, depth = hi_a - lo_a, hi_b - lo_b
        if depth < 4 or len(cells) * venue.cell ** 2 < .5 * length * depth:
            continue
        rows, cols = cells[:, 0], cells[:, 1]
        height = float(np.percentile(venue.height[rows, cols], 90))
        ground = float(np.median(venue.top[rows, cols] - venue.height[rows, cols]))
        ring = [[cx + a[0] * s + b[0] * t, cz + a[1] * s + b[1] * t] for s, t in
                ((lo_a, lo_b), (hi_a, lo_b), (hi_a, hi_b), (lo_a, hi_b))]
        stand = length > 2.5 * depth and length > 30 and near_track(cx, cz)
        out.append(dict(source='lidar', kind='stand' if stand else 'block', height=round(min(height, 60.), 1),
                        y=round(ground - base, 1), ring=[[round(p, 1), round(q, 1)] for p, q in ring]))
    out.sort(key=lambda item: item['ring'][0])
    return out
