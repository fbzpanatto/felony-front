"""Coarse DEM around each drift challenge road, for the horizon ring beyond the detailed terrain."""
import argparse
import gzip
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'shared'))
import road

URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
LEVELS = {'far': dict(zoom=12, step=120, margin=6600, budget=160_000), 'horizon': dict(zoom=10, step=600, margin=40_000, budget=80_000)}
TRACKS = {
    'sp123': dict(lon0=-45, false_n=10_000_000, axis='src/app/services/challenges/mountain/sp123.geojson.json'),
    'haruna': dict(lon0=141, false_n=0, axis='public/assets/places/haruna/v1/survey.json'),
    'fafe': dict(lon0=-9, false_n=0, axis='public/assets/places/fafe/v1/survey.json'),
    'rastro': dict(lon0=-51, false_n=10_000_000, axis='public/assets/places/rastro/v1/survey.json'),
}


def road_bounds(path):
    data = json.loads((road.ROOT / path).read_bytes())
    xy = np.array(data['axis'] if 'axis' in data else data['geometry']['coordinates'])[:, :2]
    return xy.min(axis=0), xy.max(axis=0)


def build(track, level, fetch):
    spec, cfg = TRACKS[track], LEVELS[level]
    ZOOM, STEP, MARGIN = cfg['zoom'], cfg['step'], cfg['margin']
    road.LON0, road.FALSE_N, road.DEM_ZOOM = spec['lon0'], spec['false_n'], ZOOM
    low, high = road_bounds(spec['axis'])
    x, y = (np.floor((low - MARGIN) / STEP) * STEP).astype(int).tolist()
    east, north = high + MARGIN
    grid = np.meshgrid(np.arange(x, east + STEP, STEP), np.arange(y, north + STEP, STEP))
    latlon = road.utm_inverse(*grid)
    tx, ty = road.latlon_to_pixel(*latlon)
    x0, x1, y0, y1 = [int(v // 256) for v in (tx.min() - 1, tx.max() + 1, ty.min() - 1, ty.max() + 1)]
    tiles = {}
    for i in range(x0, x1 + 1):
        for j in range(y0, y1 + 1):
            path = road.CACHE / f'terrarium/{ZOOM}/{i}/{j}.png'
            road.ensure(path, fetch, URL.format(z=ZOOM, x=i, y=j), None, road.validate_png)
            tiles[i, j] = path
    # The sea surface, not the Terrarium bathymetry, is what the horizon shows.
    heights = np.maximum(road.Dem((x0, x1, y0, y1), tiles).sample(*latlon), 0).round().astype(int)
    assert heights.max() < 3000
    pack = road.dump(dict(x=x, y=y, step=STEP, cols=heights.shape[1], rows=heights.shape[0], heights=heights.ravel().tolist(),
                          credits=['Mapzen Terrain Tiles, AWS Open Data (Terrarium)'], source=URL.replace('{z}', str(ZOOM))))
    size = len(gzip.compress(pack, mtime=0))
    assert size < cfg['budget']
    out = road.ROOT / f'public/assets/places/{track}/v1/{level}.json'
    out.write_bytes(pack)
    print(f'{track} {level}: {heights.shape[1]}x{heights.shape[0]} at {STEP} m, {heights.min()}-{heights.max()} m, gzip {size} bytes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('tracks', nargs='*', default=list(TRACKS))
    parser.add_argument('--fetch', action='store_true')
    args = parser.parse_args()
    for name in args.tracks:
        for level in LEVELS:
            build(name, level, args.fetch)
