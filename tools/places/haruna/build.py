import argparse
import gzip
import hashlib
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'shared'))
import road

OSM = 'https://api.openstreetmap.org/api/0.6/map.json?bbox=138.884,36.47,138.932,36.502'
WAYS = [405586761, 405586760, 691869703, 1574747382, 1576969851, 1576969852, 1574747381]
OUTPUT = road.ROOT / 'public/assets/places/haruna/v1'


def axis(path):
    elements = json.loads(path.read_bytes())['elements']
    nodes = {o['id']: (o['lat'], o['lon']) for o in elements if o['type'] == 'node'}
    ways = {o['id']: o for o in elements if o['type'] == 'way'}
    ids = []
    for key in WAYS:
        way = ways[key]
        tags = way['tags']
        assert tags['ref'] == '33' and tags['lanes'] in ('2', '3')
        assert tags.get('oneway', 'no') == 'no' and 'bridge' not in tags and 'tunnel' not in tags
        part = way['nodes'][::-1]
        assert not ids or ids[-1] == part[0]
        ids.extend(part[1:] if ids else part)
    assert ids[0] == 2071819933 and ids[-1] == 12484150293
    ll = np.array([nodes[i] for i in ids])
    xy = np.column_stack(road.utm_forward(*ll.T))
    assert np.max(np.abs(np.column_stack(road.utm_inverse(*xy.T)) - ll)) < 1e-9
    return xy.round(3)


def build(fetch):
    osm = road.CACHE / 'haruna/map.json'
    road.ensure(osm, fetch, OSM, None, road.validate_overpass)
    road.LON0, road.FALSE_N = 141, 0  # UTM 54N
    xy = axis(osm)
    chain = np.r_[0, np.cumsum(np.linalg.norm(np.diff(xy, axis=0), axis=1))]
    assert 7280 < chain[-1] < 7310 and np.all(np.diff(chain) > 0)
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
    heights = np.round(road.smooth_profile(raw, stations, []), 3)
    assert 400 < heights[0] - heights[-1] < 420
    grade = np.max(np.abs(np.diff(heights) / np.diff(stations)))
    assert grade < .121
    # Half-spaced gates keep their cross sections inside the tight hairpins.
    samples = np.linspace(0, chain[-1], round(chain[-1] / 5) + 1)
    points = np.column_stack([np.interp(samples, chain, column) for column in xy.T])
    heights = np.interp(samples, stations, heights)
    pack = road.dump(dict(axis=xy.tolist(), coordinates=np.column_stack((points, heights)).round(3).tolist(),
                          length=chain[-1], terrain=dict(x=x, y=y, step=step, cols=terrain.shape[1],
                                                       rows=terrain.shape[0], heights=terrain.ravel().tolist())))
    size = len(gzip.compress(pack, mtime=0))
    assert size < 65536
    manifest = dict(version=1, route='Gunma 33, Yaseone Pass to Ikaho', projection='UTM 54N',
                    credits=['© OpenStreetMap contributors, ODbL https://www.openstreetmap.org/copyright',
                             'Mapzen Terrain Tiles, AWS Open Data (Terrarium)'],
                    sources=[OSM, road.DEM_URL], ways=WAYS, kmOriginNode=2071819933, kmQuality='approx',
                    interpretation='Two lanes throughout, including passing sections. Local km from the pass.',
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
