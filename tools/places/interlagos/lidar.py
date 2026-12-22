"""Rasterise the PMSP 2017 LiDAR tiles around Interlagos into cached grids.

Needs laspy with the lazrs backend, kept out of the system Python:
  python3 -m venv tools/places/.cache/venv
  tools/places/.cache/venv/bin/pip install "laspy[lazrs]==2.7.0" numpy pillow
  tools/places/.cache/venv/bin/python tools/places/interlagos/lidar.py [--fetch]
"""
import argparse
import hashlib
import json
import sys
from pathlib import Path

import laspy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'shared'))
import road

LAZ_URL = 'https://laz-m3dc-pmsp.s3.sa-east-1.amazonaws.com/MDS_color_{}.laz'
SHEETS = ['3333-423', '3333-424', '3333-433', '3333-434', '3333-451', '3333-452', '3333-453', '3333-454',
          '3333-461', '3333-462', '3333-463', '3333-464', '3335-221', '3335-222', '3335-231', '3335-232']
CACHE = road.CACHE / 'interlagos'
# Classes in the PMSP survey: 2 ground, 20 paved ground (median 0.27 m above class 2), 5 trees, 6 buildings.
GROUND = (2, 20)
GRIDS = {
    'venue': dict(x=326490, y=7378410, cols=1840, rows=2580, cell=.5),
    'area': dict(x=325800, y=7378780, cols=1085, rows=1170, cell=2),
}


def validate_laz(body):
    if body[:4] != b'LASF':
        raise ValueError('not a LAS file')


def rasterise(paths, grid):
    x0, y0, cols, rows, cell = (grid[k] for k in ('x', 'y', 'cols', 'rows', 'cell'))
    n = cols * rows
    gsum, gcnt = np.zeros(n), np.zeros(n, np.int32)
    top, topc = np.full(n, -1e9, np.float32), np.zeros(n, np.uint8)
    color, light, cnt = np.zeros((n, 3)), np.zeros(n), np.zeros(n, np.int32)
    for path in paths:
        with laspy.open(path) as source:
            for chunk in source.chunk_iterator(2_000_000):
                ix = np.floor((np.asarray(chunk.x) - x0) / cell).astype(int)
                iy = np.floor((y0 - np.asarray(chunk.y)) / cell).astype(int)
                ok = (ix >= 0) & (ix < cols) & (iy >= 0) & (iy < rows)
                if not ok.any():
                    continue
                k = iy[ok] * cols + ix[ok]
                z = np.asarray(chunk.z, np.float32)[ok]
                cls = np.asarray(chunk.classification, np.uint8)[ok]
                ground = np.isin(cls, GROUND)
                np.add.at(gsum, k[ground], z[ground])
                np.add.at(gcnt, k[ground], 1)
                order = np.lexsort((k, z))
                ko, zo = k[order], z[order]
                higher = zo > top[ko]
                top[ko[higher]] = zo[higher]
                topc[ko[higher]] = cls[order][higher]
                for i, band in enumerate((chunk.red, chunk.green, chunk.blue)):
                    np.add.at(color[:, i], k, np.asarray(band)[ok] / 256)
                np.add.at(light, k, np.asarray(chunk.intensity)[ok])
                np.add.at(cnt, k, 1)
    shape = rows, cols
    return dict(ground=np.where(gcnt > 0, gsum / np.maximum(gcnt, 1), np.nan).astype(np.float32).reshape(shape),
                top=np.where(cnt > 0, top, np.nan).astype(np.float32).reshape(shape), topClass=topc.reshape(shape),
                rgb=(color / np.maximum(cnt, 1)[:, None]).round().astype(np.uint8).reshape(*shape, 3),
                intensity=(light / np.maximum(cnt, 1)).astype(np.float32).reshape(shape), **grid)


def build(fetch):
    paths = []
    for sheet in SHEETS:
        path = CACHE / f'lidar/MDS_color_{sheet}.laz'
        road.ensure(path, fetch, LAZ_URL.format(sheet), None, validate_laz)
        paths.append(path)
    digests = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in paths}
    for name, grid in GRIDS.items():
        raster = rasterise(paths, grid)
        np.savez_compressed(CACHE / f'raster-{name}.npz', **raster)
        print(name, f'ground cover {np.isfinite(raster["ground"]).mean():.1%}', flush=True)
    (CACHE / 'lidar.json').write_bytes(road.dump(dict(sources=[LAZ_URL.format(s) for s in SHEETS], sha256=digests)))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--fetch', action='store_true')
    build(parser.parse_args().fetch)
