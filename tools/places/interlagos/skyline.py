"""Distant OSM towers, 2017 LiDAR neighbourhoods and the Mapzen terrain beyond the survey."""
import json
from urllib.parse import urlencode

import numpy as np
from PIL import Image

import road

TOWERS = '[out:json][timeout:40];(way["building"]["building:levels"~"^([8-9]|[1-9][0-9])$"](around:5200,-23.703,-46.699);way["building"]["height"~"^[3-9][0-9]|^1[0-9][0-9]"](around:5200,-23.703,-46.699););out center;'
TOWER_URL = 'https://overpass-api.de/api/interpreter?' + urlencode({'data': TOWERS})
ELEVATION = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/{}/{}.png'


def outer_ground(anchor, base, sources, paths, fetch):
    tiles = np.empty((512, 512))
    for x in (1516, 1517):
        for y in (2325, 2326):
            url = ELEVATION.format(x, y)
            path = road.CACHE / f'terrarium/12/{x}/{y}.png'
            road.ensure(path, fetch, url, None, road.validate_png)
            sources.append(url)
            paths.append(path)
            rgb = np.asarray(Image.open(path).convert('RGB'), dtype=float)
            j, i = (y - 2325) * 256, (x - 1516) * 256
            tiles[j:j+256, i:i+256] = rgb[:, :, 0] * 256 + rgb[:, :, 1] + rgb[:, :, 2] / 256 - 32768

    def sample(lat, lon):
        u, v = road.latlon_to_pixel(lat, lon)
        u, v = u / 4 - 1516 * 256 - .5, v / 4 - 2325 * 256 - .5
        i, j = np.floor(u).astype(int), np.floor(v).astype(int)
        assert np.min(i) >= 0 and np.min(j) >= 0 and np.max(i) < 511 and np.max(j) < 511
        a, b = u - i, v - j
        return ((1 - a) * tiles[j, i] + a * tiles[j, i+1]) * (1 - b) + (
            (1 - a) * tiles[j+1, i] + a * tiles[j+1, i+1]) * b - base

    east, south = np.meshgrid(np.arange(-5200, 5201, 100), np.arange(-5200, 5201, 100))
    heights = sample(*road.utm_inverse(anchor[0] + east, anchor[1] - south))
    return dict(x=-5250, z=-5250, cell=100, cols=105, rows=105,
                dm=np.rint(heights * 10).astype(int).ravel().tolist()), sample


def neighbourhood(area, venue, anchor, base):
    # Reduce roofs and tree crowns separately, keeping local height maxima at their real positions.
    def tops(kind, stride, minimum, count):
        rows, cols = area.rows // stride, area.cols // stride
        valid = (area.top_class == kind) & (area.height >= minimum) & np.isfinite(area.height)
        x = area.x + (np.arange(area.cols) + .5) * area.cell
        y = area.y - (np.arange(area.rows) + .5) * area.cell
        inside = ((x >= venue.x - 5) & (x <= venue.x + venue.cols * venue.cell + 5))[None, :] & (
            (y <= venue.y + 5) & (y >= venue.y - venue.rows * venue.cell - 5))[:, None]
        heights = np.where(valid & ~inside, area.height, 0)[:rows*stride, :cols*stride]
        cells = heights.reshape(rows, stride, cols, stride).transpose(0, 2, 1, 3).reshape(rows, cols, -1)
        rr, cc = np.nonzero(np.count_nonzero(cells, axis=2) >= count)
        k = cells[rr, cc].argmax(axis=1)
        r, c = rr * stride + k // stride, cc * stride + k % stride
        h = heights[r, c]
        return np.column_stack((x[c] - anchor[0], anchor[1] - y[r], area.top[r, c] - h - base, h)).round(1).tolist()

    return tops(6, 10, 2.8, 12), tops(5, 9, 4, 9)


def build(cache, area, venue, anchor, base, osm, fetch):
    path = cache / 'osm/towers.json'
    road.ensure(path, fetch, TOWER_URL, None, road.validate_overpass)
    osm.paths.append(path)
    osm.sources.append(TOWER_URL)
    relief, sample = outer_ground(anchor, base, osm.sources, osm.paths, fetch)
    blocks, trees = neighbourhood(area, venue, anchor, base)
    towers = []
    for b in sorted(json.loads(path.read_bytes())['elements'], key=lambda w: w['id']):
        lat, lon = b['center']['lat'], b['center']['lon']
        x, y = road.utm_forward(lat, lon)
        tags = b['tags']
        height = float(tags['height']) if 'height' in tags else 3.1 * int(tags['building:levels'])
        towers.append([round(float(x - anchor[0]), 1), round(float(anchor[1] - y), 1),
                       round(float(sample(lat, lon)), 1), round(height, 1), b['id']])
    road.check(len(towers) > 10 and all(20 < t[3] < 250 for t in towers), f'{len(towers)} OSM skyline towers')
    road.check(len(blocks) > 200 and len(trees) > 500, f'{len(blocks)} roof and {len(trees)} canopy samples around the venue')
    return dict(relief=relief, towers=towers, blocks=blocks, trees=trees)
