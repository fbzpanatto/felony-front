import argparse
import gzip
import hashlib
import importlib.util
import json
import sys
import urllib.parse
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'shared'))
import road
import cover

# shortcut: borrows Rastro's curve helpers in place; move them to shared/road.py when a third place needs them.
_spec = importlib.util.spec_from_file_location('rastro_build', Path(__file__).resolve().parents[1] / 'rastro/build.py')
rastro = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(rastro)

BBOX = (41.425, -8.14, 41.515, -8.03)
QUERY = ('[out:json][timeout:100];way["highway"~"^(track|unclassified|tertiary|secondary|primary|residential|service|road)$"]'
         f'({",".join(map(str, BBOX))});(._;>;);out;')
WIND = '[out:json][timeout:40];node["generator:source"="wind"](41.445,-8.13,41.515,-8.03);out body;'
LAND_BOUNDS = '(41.449,-8.127,41.514,-8.058)'
LAND = (f'[out:json][timeout:90];(way["natural"]{LAND_BOUNDS};way["landuse"]{LAND_BOUNDS};'
        f'way["barrier"~"wall"]{LAND_BOUNDS};node["natural"~"rock|stone"]{LAND_BOUNDS};);out geom;')
START = 3890223240
LEGS = [
    (267322686, 2727571673), (267288437, 2727571586), (359610200, 2710920082),
    (267606623, 2710920078), (359610199, 3642866386), (359609881, 2710920197),
    (265424621, 2710920184), (265424620, 2710920044), (359609610, 2710919997),
    (265424614, 385744172), (359609606, 3890946583), (385758068, 2842115843),
    (359615031, 2842116251),
]
GUIDE = 'https://www.rallydeportugal.pt/ResourcesUser/Documentos/2025/Guias-de-Espetaculo/GUIA---FAFE.pdf'
LOCAL = 'https://www.moreiradoreivarzeacova.pt/rally-experience'
PEREIRA = (41.488466, -8.066861)
PEDRA = (41.503898, -8.088375)
OUTPUT = road.ROOT / 'public/assets/places/fafe/v1'
MIN_RADIUS = 9
KICK = dict(height=1.6, ramp=40., drop=18.)


def ease(xy, limit):
    """Rastro's hairpin easing with a looser cut: OSM gravel tracks carry 1-3 m kinks at every junction."""
    p, _ = rastro.resample(xy, 1)
    for i in range(3000):
        tight = np.flatnonzero(rastro.radii(p) < MIN_RADIUS) + 3
        if not len(tight):
            break
        move = np.zeros(len(p), bool)
        for k in range(-3, 4):
            move[np.clip(tight + k, 1, len(p) - 2)] = True
        move[[0, -1]] = False
        mid = np.r_[p[:1], (p[:-2] + p[2:]) / 2, p[-1:]]
        p[move] += .5 * (mid[move] - p[move])
        if i % 10 == 9:
            p, _ = rastro.resample(p, 1)
    assert rastro.radii(p).min() >= MIN_RADIUS
    p, _ = rastro.resample(p, 1)
    kernel = np.exp(-.5 * (np.arange(-10, 11) / 2.5) ** 2)
    p = np.column_stack([np.convolve(np.pad(row, 10, mode='reflect', reflect_type='odd'),
                                    kernel / kernel.sum(), 'valid') for row in p.T])
    p, _ = rastro.resample(p, 2)
    p = rastro.simplify(p, .025).round(3)
    eased = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    surveyed = np.r_[0, np.cumsum(np.linalg.norm(np.diff(xy, axis=0), axis=1))]
    scale = eased[-1] / surveyed[-1]
    cut = 0.
    for q, s in zip(xy, surveyed):
        lo, hi = np.searchsorted(eased, s * scale - 120), np.searchsorted(eased, s * scale + 120) + 1
        cut = max(cut, road.project(q, p[lo:hi], eased[lo:hi] - eased[lo])[1])
    assert cut < limit, cut
    return p, cut


def kicker(s, at):
    """Ramp that ends in an 8% lip at the jump, then a smoothstep drop back to the surveyed profile."""
    rise = np.clip((s - at + KICK['ramp']) / KICK['ramp'], 0, 1) ** 2
    fall = np.clip((s - at) / KICK['drop'], 0, 1)
    return KICK['height'] * np.where(s <= at, rise, 1 - fall * fall * (3 - 2 * fall))


def axis(path):
    elements = json.loads(path.read_bytes())['elements']
    nodes = {o['id']: (o['lat'], o['lon']) for o in elements if o['type'] == 'node'}
    ways = {o['id']: o for o in elements if o['type'] == 'way'}
    ids = [START]
    for key, end in LEGS:
        segment = ways[key]['nodes']
        a, b = segment.index(ids[-1]), segment.index(end)
        assert a != b
        ids.extend(segment[a + 1:b + 1] if a < b else segment[b:a][::-1])
    assert len(set(ids)) == len(ids)
    ll = np.array([nodes[i] for i in ids])
    out = np.column_stack(road.utm_forward(*ll.T))
    assert np.max(np.abs(np.column_stack(road.utm_inverse(*out.T)) - ll)) < 1e-9
    return out.round(3), nodes, ways


def landmarks(xy, chain, nodes):
    def station(ll):
        distance, offset = road.project(np.array(road.utm_forward(*ll)), xy, chain)
        assert offset < 15, (ll, offset)
        return round(distance, 1)

    vila = [station(nodes[i]) for i in (2727571673, 2727571586)]
    confurco = [station(nodes[i]) for i in (385744172, 3890946583)]
    pereira, jump = station(PEREIRA), station(PEDRA)
    assert 4350 < vila[0] < vila[1] < 4700
    assert 7500 < pereira < 7600
    assert 9100 < confurco[0] < confurco[1] < 9250
    assert 10680 < jump < 10800
    return dict(vila=vila, pereira=pereira, confurco=confurco, jump=jump)


def build(fetch):
    osm = road.CACHE / 'fafe/map.json'
    road.ensure(osm, fetch, road.OVERPASS_URL, urllib.parse.urlencode({'data': QUERY}).encode(), road.validate_overpass)
    turbines = road.CACHE / 'fafe/turbines.json'
    road.ensure(turbines, fetch, road.OVERPASS_URL, urllib.parse.urlencode({'data': WIND}).encode(), road.validate_overpass)
    road.LON0, road.FALSE_N = -9, 0  # UTM 29N
    surveyed, nodes, ways = axis(osm)
    xy, shift = ease(surveyed, 10)
    chain = np.r_[0, np.cumsum(np.linalg.norm(np.diff(xy, axis=0), axis=1))]
    assert 11175 < chain[-1] < 11185 and np.all(np.diff(chain) > 0)
    stage = landmarks(xy, chain, nodes)
    jump_at = stage['jump']
    towers = []
    for node in json.loads(turbines.read_bytes())['elements']:
        point = np.array(road.utm_forward(node['lat'], node['lon']))
        distance, offset = road.project(point, xy, chain)
        if offset < 1800:
            assert offset > 8, (node['id'], distance, offset)
            towers.append((point - xy[0]).round(1).tolist())
    assert towers
    scenery = road.dump(towers)
    features = road.CACHE / 'fafe/cover.json'
    road.ensure(features, fetch, road.OVERPASS_URL, urllib.parse.urlencode({'data': LAND}).encode(), road.validate_overpass)
    land = cover.landscape(fetch, xy, chain, features)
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
    heights = np.round(road.smooth_profile(list(raw), stations, [dict(fromIndex=0, structure='road')]), 3)
    grade = np.max(np.abs(np.diff(heights) / np.diff(stations)))
    assert grade < .125
    samples = np.linspace(0, chain[-1], round(chain[-1] / 5) + 1)
    points = np.column_stack([np.interp(samples, chain, column) for column in xy.T])
    heights = np.interp(samples, stations, heights) + kicker(samples, jump_at) + .5 * kicker(samples, stage['pereira'])
    lip = np.diff(heights) / np.diff(samples)
    assert lip.max() < .22 and lip.min() > -.23, (lip.max(), lip.min())
    pack = road.dump(dict(axis=xy.tolist(), coordinates=np.column_stack((points, heights)).round(3).tolist(),
                          length=chain[-1], stage=stage,
                          terrain=dict(x=x, y=y, step=step, cols=terrain.shape[1],
                                       rows=terrain.shape[0], heights=terrain.ravel().tolist())))
    size = len(gzip.compress(pack, mtime=0))
    manifest = dict(version=1, route='Fafe special stage, Vila Pouca to Pedra Sentada via Pereira and Confurco',
                    projection='UTM 29N',
                    credits=['© OpenStreetMap contributors, ODbL https://www.openstreetmap.org/copyright',
                             'Mapzen Terrain Tiles, AWS Open Data (Terrarium)',
                             '© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium',
                             'Tree cover resampled at 16 m, CC BY 4.0 https://creativecommons.org/licenses/by/4.0/',
                             'Automóvel Club de Portugal, Fafe spectator guide 2025',
                             'União de Freguesias de Moreira do Rei e Várzea Cova, Rally Experience'],
                    sources=[road.OVERPASS_URL + ' ' + QUERY, road.OVERPASS_URL + ' ' + WIND, road.DEM_URL, GUIDE, LOCAL, cover.URL, road.OVERPASS_URL + ' ' + LAND],
                    ways=[key for key, end in LEGS], startNode=START, endNode=LEGS[-1][1],
                    surfaces=[ways[key]['tags'].get('surface', ways[key]['tags']['highway']) for key, end in LEGS],
                    kmQuality='approx',
                    interpretation=f'OSM way chain matched to the spectator areas. Timing lines, road width, '
                                   f'turbine heights, tarmac transitions and crests are interpreted. Maximum axis shift {shift:.1f} m. '
                                   f'Pereira and Pedra Sentada use 0.8 m and 1.6 m ramps over 40 m, with an 18 m drop.',
                    sha256={str(p.relative_to(road.CACHE)): hashlib.sha256(p.read_bytes()).hexdigest()
                            for p in [osm, turbines, features, *sorted(cover.CACHE.glob("*.bin")), *tiles.values()]},
                    gzipBytes={'land.json': len(gzip.compress(land, mtime=0)), 'survey.json': size, 'wind.json': len(gzip.compress(scenery, mtime=0))})
    OUTPUT.mkdir(parents=True, exist_ok=True)
    (OUTPUT / 'land.json').write_bytes(land)
    (OUTPUT / 'wind.json').write_bytes(scenery)
    (OUTPUT / 'survey.json').write_bytes(pack)
    (OUTPUT / 'manifest.json').write_bytes(road.dump(manifest))
    print(f'{chain[-1]:.1f} m, {heights[0]:.1f} to {heights[-1]:.1f} m, max grade {grade:.2%}, '
          f'jump at {jump_at:.0f} m, eased {shift:.1f} m, gzip {size} bytes')
    assert size < 131072


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--fetch', action='store_true')
    build(parser.parse_args().fetch)
