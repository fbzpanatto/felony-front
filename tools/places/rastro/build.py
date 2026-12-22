import argparse
import gzip
import hashlib
import json
import sys
import urllib.parse
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'shared'))
import road

WAYS = [998927119, 998927115, 998927118, 706539547, 727758956, 727758955]
QUERY = f'[out:json][timeout:60];way(id:{",".join(map(str, WAYS))});(._;>;);out body;'
BRIDGE = 727758956
OUTPUT = road.ROOT / 'public/assets/places/rastro/v1'
MIN_RADIUS = 5


def resample(p, spacing):
    chain = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    s = np.linspace(0, chain[-1], max(2, round(chain[-1] / spacing)) + 1)
    return np.column_stack([np.interp(s, chain, column) for column in p.T]), s


def simplify(p, tolerance=.02):
    keep, stack = {0, len(p) - 1}, [(0, len(p) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        u, w = p[b] - p[a], p[a + 1:b] - p[a]
        d = np.abs(u[0] * w[:, 1] - u[1] * w[:, 0]) / max(np.linalg.norm(u), 1e-9)
        k = int(np.argmax(d))
        if d[k] > tolerance:
            keep.add(a + 1 + k)
            stack += [(a, a + 1 + k), (a + 1 + k, b)]
    return p[sorted(keep)]


def radii(p, reach=3):
    a, b, c = p[:-2 * reach], p[reach:-reach], p[2 * reach:]
    u, v = b - a, c - a
    cross = np.abs(u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0])
    return np.linalg.norm(u, axis=1) * np.linalg.norm(c - b, axis=1) * np.linalg.norm(v, axis=1) / (2 * cross + 1e-12)


def ease(xy):
    """Smooth the jagged OSM hairpin apexes (radius 2-4 m) to MIN_RADIUS; a larger radius cuts the stacked hairpins."""
    p, _ = resample(xy, 1)
    for i in range(3000):
        tight = np.flatnonzero(radii(p) < MIN_RADIUS) + 3
        if not len(tight):
            break
        move = np.zeros(len(p), bool)
        for k in range(-3, 4):
            move[np.clip(tight + k, 1, len(p) - 2)] = True
        move[[0, -1]] = False
        mid = np.r_[p[:1], (p[:-2] + p[2:]) / 2, p[-1:]]
        p[move] += .5 * (mid[move] - p[move])
        if i % 10 == 9:
            p, _ = resample(p, 1)
    assert radii(p).min() >= MIN_RADIUS
    p, eased = resample(p, 2)
    surveyed = np.r_[0, np.cumsum(np.linalg.norm(np.diff(xy, axis=0), axis=1))]
    scale = eased[-1] / surveyed[-1]
    cut = 0.
    for q, s in zip(xy, surveyed):
        lo, hi = np.searchsorted(eased, s * scale - 120), np.searchsorted(eased, s * scale + 120) + 1
        cut = max(cut, road.project(q, p[lo:hi], eased[lo:hi] - eased[lo])[1])
    assert cut < 2.5
    return simplify(p), cut


def axis(path):
    elements = json.loads(path.read_bytes())['elements']
    nodes = {o['id']: (o['lat'], o['lon']) for o in elements if o['type'] == 'node'}
    ways = {o['id']: o for o in elements if o['type'] == 'way'}
    ids, bridge = [], None
    for key in WAYS:
        tags = ways[key]['tags']
        assert tags['ref'] == 'SC-390' and tags['lanes'] == '2'
        assert tags.get('oneway', 'no') == 'no' and 'tunnel' not in tags
        assert ('bridge' in tags) == (key == BRIDGE)
        part = ways[key]['nodes']
        assert not ids or ids[-1] == part[0]
        if key == BRIDGE:
            bridge = (len(ids) - 1, len(ids) - 1 + len(part) - 1)
        ids.extend(part[1:] if ids else part)
    assert ids[0] == 8708971227 and ids[-1] == 776718048
    ll = np.array([nodes[i] for i in ids])
    xy = np.column_stack(road.utm_forward(*ll.T))
    assert np.max(np.abs(np.column_stack(road.utm_inverse(*xy.T)) - ll)) < 1e-9
    return xy.round(3), bridge


def build(fetch):
    osm = road.CACHE / 'rastro/map.json'
    road.ensure(osm, fetch, road.OVERPASS_URL, urllib.parse.urlencode({'data': QUERY}).encode(), road.validate_overpass)
    road.LON0 = -51  # UTM 22S
    surveyed, bridge = axis(osm)
    xy, shift = ease(surveyed)
    xy = xy.round(3)
    chain = np.r_[0, np.cumsum(np.linalg.norm(np.diff(xy, axis=0), axis=1))]
    assert 6740 < chain[-1] < 6790 and np.all(np.diff(chain) > 0)
    bridge = [road.project(surveyed[i], xy, chain)[0] for i in bridge]
    assert 10 < bridge[1] - bridge[0] < 16
    stations, points = road.resample(xy, chain)
    step = 30
    x, y = (np.floor((xy.min(axis=0) - 1050) / step) * step).astype(int).tolist()
    east, north = xy.max(axis=0) + 1050
    grid = np.meshgrid(np.arange(x, east + step, step), np.arange(y, north + step, step))
    latlon = road.utm_inverse(*grid)
    tx, ty = road.latlon_to_pixel(*latlon)
    x0, x1, y0, y1 = [int(v // 256) for v in (tx.min()-1, tx.max()+1, ty.min()-1, ty.max()+1)]
    tiles = {}
    for i in range(x0, x1 + 1):
        for j in range(y0, y1 + 1):
            path = road.DEM_CACHE / f'{i}/{j}.png'
            road.ensure(path, fetch, road.DEM_URL.format(x=i, y=j), None, road.validate_png)
            tiles[i, j] = path
    dem = road.Dem((x0, x1, y0, y1), tiles)
    terrain = dem.sample(*latlon).round().astype(int)
    raw = dem.sample(*road.utm_inverse(*points.T))
    at = np.searchsorted(stations, bridge)
    runs = [dict(fromIndex=0, structure='road'), dict(fromIndex=int(at[0]) - 1, structure='bridge'),
            dict(fromIndex=int(at[1]), structure='road')]
    heights = np.round(road.smooth_profile(list(raw), stations, runs), 3)
    assert 640 < heights[0] - heights[-1] < 690
    grade = np.max(np.abs(np.diff(heights) / np.diff(stations)))
    assert grade < .125
    # Half-spaced gates keep their cross sections inside the tight hairpins.
    samples = np.linspace(0, chain[-1], round(chain[-1] / 5) + 1)
    points = np.column_stack([np.interp(samples, chain, column) for column in xy.T])
    heights = np.interp(samples, stations, heights)
    pack = road.dump(dict(axis=xy.tolist(), coordinates=np.column_stack((points, heights)).round(3).tolist(),
                          length=chain[-1], terrain=dict(x=x, y=y, step=step, cols=terrain.shape[1],
                                                       rows=terrain.shape[0], heights=terrain.ravel().tolist())))
    size = len(gzip.compress(pack, mtime=0))
    assert size < 65536
    manifest = dict(version=1, route='SC-390, Serra do Rio do Rastro, belvedere to the end of the concrete pavement',
                    projection='UTM 22S',
                    credits=['© OpenStreetMap contributors, ODbL https://www.openstreetmap.org/copyright',
                             'Mapzen Terrain Tiles, AWS Open Data (Terrarium)'],
                    sources=[road.OVERPASS_URL + ' ' + QUERY, road.DEM_URL], ways=WAYS, kmOriginNode=8708971227,
                    kmQuality='approx',
                    interpretation=f'Two lanes throughout. Local km from the belvedere. Short bridge drawn as road. '
                                   f'Jagged hairpin apexes smoothed to a {MIN_RADIUS} m centreline radius, at most {shift:.1f} m from OSM.',
                    sha256={str(p.relative_to(road.CACHE)): hashlib.sha256(p.read_bytes()).hexdigest()
                            for p in [osm, *tiles.values()]}, gzipBytes={'survey.json': size})
    OUTPUT.mkdir(parents=True, exist_ok=True)
    (OUTPUT / 'survey.json').write_bytes(pack)
    (OUTPUT / 'manifest.json').write_bytes(road.dump(manifest))
    print(f'{chain[-1]:.1f} m, {heights[0]:.1f} to {heights[-1]:.1f} m, max grade {grade:.2%}, gzip {size} bytes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--fetch', action='store_true')
    build(parser.parse_args().fetch)
