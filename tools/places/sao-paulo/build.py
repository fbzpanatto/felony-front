import argparse
import gzip
import hashlib
import importlib.util
import json
import math
import sys
import urllib.parse
from collections import Counter
from pathlib import Path

import numpy as np

TOWN = Path(__file__).resolve().parents[1] / 'campos-town'
sys.path[:0] = [str(TOWN), str(TOWN.parent)]
_spec = importlib.util.spec_from_file_location('campos_town_build', TOWN / 'build.py')
town = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(town)

from network import PORTAL, Edge, inside, round_trip, select  # noqa: E402
from portal import CUT_X, EXPRESS, PORTAL_IN, PORTALS, open_portal  # noqa: E402
from street_bends import round_bends  # noqa: E402
from carriageways import consolidate  # noqa: E402
from carriageway_spacing import separate  # noqa: E402
from grade_separation import structures  # noqa: E402
from deck_profile import round_breaks  # noqa: E402
from level_spacing import clear_sides  # noqa: E402
from rings import even_rings  # noqa: E402
from mouth_heights import level_mouths  # noqa: E402
from level_assignment import assign_levels  # noqa: E402
from side_heights import level_sides  # noqa: E402
from doubles import drop_doubles, drop_returns, drop_stubs, pair_up  # noqa: E402
from spurs import SPUR_M, prune_spurs  # noqa: E402
from islets import simplify_islets  # noqa: E402
from lakes import dug  # noqa: E402
from osm_tags import lanes, layer  # noqa: E402

geo = town.geo
PLACE = 'sao-paulo'
EDGE_BLEND_M = 60
SPACINGS = 3
CACHE = geo.CACHE / 'sao-paulo/overpass.json'
OUT = geo.ROOT / 'public/assets/places/sao-paulo/v1'
BBOX = (-23.602, -46.676, -23.505, -46.612)
QUERY = ('[out:json][timeout:180][bbox:-23.602,-46.676,-23.505,-46.612];'
         '(way[highway];way[leisure~"^(park|garden|recreation_ground|stadium|pitch|track)$"];way[place=square];'
         'way[waterway];way[natural=water];way[railway~"^(rail|subway)$"];way[tourism~"^(museum|attraction)$"];way[building][name];'
         'node[place];node[barrier];node[tourism~"^(museum|attraction)$"];node[amenity=fuel];);out body geom;')
# Marginal Tietê Expressa at the east edge: the only way out, toward SP-070.
PORTAL_LATLON = (-23.52180, -46.61330)
PERIMETER = ((-5880, 1760), (CUT_X + .05, 1760), (CUT_X + .05, -8550), (-5880, -8550))
CLASSES = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'motorway_link', 'trunk_link', 'primary_link',
           'secondary_link', 'tertiary_link', 'residential', 'living_street', 'unclassified'}
FEATURES = ('waterway', 'leisure', 'natural', 'place')
KINDS = {'river', 'stream', 'canal', 'water', 'park', 'garden', 'recreation_ground', 'stadium', 'pitch', 'square'}
LANDMARKS = {'Parque Ibirapuera', 'Mercado Livre Arena Pacaembu', 'Rio Tietê'}
STREETS = {'Avenida Paulista', 'Viaduto do Chá', 'Elevado Presidente João Goulart', 'Avenida Vinte e Três de Maio'}
POIS = {
    'Marginal Tietê · SP-070': PORTAL_LATLON, 'Ponte das Bandeiras': (-23.5185, -46.6301), 'Estação da Luz': (-23.5351, -46.6353),
    'Minhocão': (-23.5364, -46.6527), 'Viaduto do Chá': (-23.5461, -46.6385), 'Catedral da Sé': (-23.5513, -46.6343),
    'Pacaembu': (-23.5478, -46.6653), 'MASP': (-23.5615, -46.6560), 'Parque Ibirapuera': (-23.5877, -46.6582),
}
OPENING_PX, BLUR_PX = 9, 1.6
GRADE_SIGMA_M, GRADE_RADIUS, GRADE_SUPPORT = 30., 10, .05
W, H, STEP = geo.TILE_W, geo.TILE_H, geo.STEP_M


def tile_range() -> tuple[int, int, int, int]:
    gx, gy = geo.latlon_to_pixel(np.array(BBOX[::2]), np.array(BBOX[1::2]))
    x0, x1 = sorted(int(v // 256) for v in gx)
    y0, y1 = sorted(int(v // 256) for v in gy)
    return x0 - 1, x1 + 1, y0 - 1, y1 + 1


def bare_earth(grid: np.ndarray) -> np.ndarray:
    """SRTM is a surface model: open away the towers, then soften what the opening leaves."""
    def sweep(a: np.ndarray, reduce, size: int) -> np.ndarray:
        for axis in (0, 1):
            pad = [(0, 0), (0, 0)]
            pad[axis] = (size // 2, size // 2)
            a = reduce(np.lib.stride_tricks.sliding_window_view(np.pad(a, pad, mode='edge'), size, axis=axis), axis=-1)
        return a

    opened = sweep(sweep(grid, np.min, OPENING_PX), np.max, OPENING_PX)
    kernel = np.exp(-.5 * (np.arange(-4, 5) / BLUR_PX) ** 2)
    return sweep(opened, lambda w, axis: w @ (kernel / kernel.sum()), 9)


def source(fetch: bool) -> tuple[dict, geo.Dem, dict]:
    geo.ensure(CACHE, fetch, geo.OVERPASS_URL, urllib.parse.urlencode({'data': QUERY}).encode(), geo.validate_overpass)
    raw = CACHE.read_bytes()
    osm = json.loads(raw)
    if 'remark' in osm:
        raise ValueError(osm['remark'])
    x0, x1, y0, y1 = tile_range()
    paths = {(x, y): geo.DEM_CACHE / str(x) / f'{y}.png' for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)}
    digest = hashlib.sha256()
    for (x, y), path in paths.items():
        geo.ensure(path, fetch, geo.DEM_URL.format(x=x, y=y), None, geo.validate_png)
        digest.update(path.read_bytes())
    dem = geo.Dem((x0, x1, y0, y1), paths)
    dem.grid = bare_earth(dem.grid)
    return osm, dem, dict(
        query=QUERY, overpassSha256=hashlib.sha256(raw).hexdigest(), demSha256=digest.hexdigest(),
        demZoom=geo.DEM_ZOOM, osmDate=osm['osm3s']['timestamp_osm_base'])


EAST, NORTH = (float(v) for v in geo.utm_forward(*PORTAL_LATLON))


def project(ways: dict[int, dict]) -> dict[int, tuple[float, float]]:
    coords = {n: (p['lat'], p['lon']) for w in ways.values() for n, p in zip(w['nodes'], w['geometry'])}
    east, north = geo.utm_forward(*np.array(list(coords.values())).T)
    points = dict(zip(coords, zip((east - EAST).tolist(), (north - NORTH).tolist())))
    points[PORTAL] = (0., 0.)
    return points


def street_level(heights, dem: geo.Dem, deck: dict[int, tuple[int, int, int]]):
    """Blocks sit at the level of their streets: spread the deck-minus-ground offset into them."""
    xs, ys, zs = (np.array(v) / 100 for v in zip(*deck.values()))
    col, row = np.rint(xs / STEP).astype(int), np.rint(zs / STEP).astype(int)
    c0, r0 = col.min() - 2 * GRADE_RADIUS, row.min() - 2 * GRADE_RADIUS
    shape = (row.max() - r0 + 2 * GRADE_RADIUS + 1, col.max() - c0 + 2 * GRADE_RADIUS + 1)
    offset = ys - heights(dem, xs, zs)
    total, weight = np.zeros(shape), np.zeros(shape)
    np.add.at(total, (row - r0, col - c0), offset)
    np.add.at(weight, (row - r0, col - c0), 1)
    kernel = np.exp(-.5 * (np.arange(-GRADE_RADIUS, GRADE_RADIUS + 1) * STEP / GRADE_SIGMA_M) ** 2)
    for axis in (0, 1):
        total = np.apply_along_axis(np.convolve, axis, total, kernel, mode='same')
        weight = np.apply_along_axis(np.convolve, axis, weight, kernel, mode='same')
    field = total / np.maximum(weight, 1e-9) * np.minimum(1, weight / GRADE_SUPPORT)

    def at(_: geo.Dem, x: np.ndarray, z: np.ndarray) -> np.ndarray:
        c, r = np.rint(x / STEP).astype(int) - c0, np.rint(z / STEP).astype(int) - r0
        inside_grid = (r >= 0) & (r < shape[0]) & (c >= 0) & (c < shape[1])
        lift = np.zeros(np.shape(x))
        lift[inside_grid] = field[r[inside_grid], c[inside_grid]]
        return heights(dem, x, z) + lift
    return at


def pois() -> list[dict]:
    lat, lon = np.array(list(POIS.values())).T
    east, north = geo.utm_forward(lat, lon)
    return [dict(name=n, x=round(float(e - EAST), 1), z=round(float(NORTH - m), 1)) for n, e, m in zip(POIS, east, north)]


MIN_POND_M2 = 2500.
CHANNELS = {'river', 'stream', 'canal'}
RIVER_END_X = CUT_X - 150


def features(ways: dict[int, dict], points: dict) -> list[dict]:
    found = []
    for wid, way in sorted(ways.items()):
        t = way['tags']
        kind = next((t[k] for k in FEATURES if k in t), None)
        buried = t.get('tunnel') or t.get('location') == 'underground' or t.get('layer', '0').startswith('-')
        if kind not in KINDS or 'highway' in t or buried:
            continue
        path = [points[n] for n in way['nodes']]
        xs, ys = [x for x, _ in path], [y for _, y in path]
        # Fountains and reflecting pools read as puddles at map scale.
        if kind == 'water' and (max(xs) - min(xs)) * (max(ys) - min(ys)) < MIN_POND_M2:
            continue
        if not any(inside(p, PERIMETER) for p in path):
            continue
        for run in (river_runs(path) if kind in CHANNELS else [path]):
            found.append(dict(id=wid, kind=kind, name=t.get('name'), p=[v for x, y in run for v in (round(x*100), round(-y*100))]))
    return found


def river_runs(path: list) -> list[list]:
    """The parts of a channel west of RIVER_END_X: the game carves a channel bed and the SP-070 lead has no river."""
    runs, run = [], []
    for a, b in zip(path, path[1:]):
        if a[0] <= RIVER_END_X and not run:
            run = [a]
        if (a[0] <= RIVER_END_X) != (b[0] <= RIVER_END_X):
            t = (RIVER_END_X - a[0]) / (b[0] - a[0])
            run.append((RIVER_END_X, a[1] + t * (b[1] - a[1])))
            if b[0] > RIVER_END_X:
                runs.append(run)
                run = []
            else:
                run = [run[-1]]
        if b[0] <= RIVER_END_X:
            run.append(b)
    if len(run) > 1:
        runs.append(run)
    return [r for r in runs if len(r) > 1]


def check(ok: bool, message: str) -> None:
    if not ok:
        raise ValueError(message)


def verify(manifest: dict, tiles: dict, edges: list[Edge]) -> None:
    cols, rows = manifest['terrain']['cols'], manifest['terrain']['rows']
    nodes, occurrences, length = {}, Counter(), 0.
    for (i, j), t in tiles.items():
        check(len(t['h']) == cols * rows, f'grid {i},{j}')
        if (i + 1, j) in tiles:
            check(t['h'][cols-1::cols] == tiles[i+1, j]['h'][::cols], f'east seam {i},{j}')
        if (i, j + 1) in tiles:
            check(t['h'][-cols:] == tiles[i, j+1]['h'][:cols], f'south seam {i},{j}')
        for wid, a, b, x, y, z, u, v, w in t['roads']:
            for n, p in ((a, (x, y, z)), (b, (u, v, w))):
                check(nodes.setdefault(n, p) == p, f'road seam {n}')
                occurrences[n] += 1
            length += math.hypot(u - x, w - z) / 100
    for n in PORTALS:
        check(n in nodes and nodes[n][0] == round(CUT_X * 100) and occurrences[n] == 1, f'portal {n} at the east edge {nodes.get(n)}')
    check(round_trip(edges) >= {n for e in edges for n in (e.a, e.b)}, 'every node reachable both ways from the portal')
    names = {r.get('name') for r in manifest['roads'].values()}
    check(STREETS <= names, f'landmark streets {sorted(STREETS - names)}')
    kinds = {f['name'] for f in manifest['features']}
    check(LANDMARKS <= kinds, f'landmarks {sorted(LANDMARKS - kinds)}')
    dead = sum(1 for n, c in occurrences.items() if c == 1 and n not in PORTALS)
    print(f'{length/1000:.1f} km of street, {len(nodes)} nodes, {dead} dead ends')


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--fetch', action='store_true')
    args = parser.parse_args()
    osm, dem, sources = source(args.fetch)
    alt = float(dem.sample(*PORTAL_LATLON))

    def heights(_: geo.Dem, x: np.ndarray, z: np.ndarray) -> np.ndarray:
        return dem.sample(*geo.utm_inverse(EAST + x, NORTH - z)) - alt

    ways = {w['id']: w for w in osm['elements'] if w['type'] == 'way'}
    barriers = {a['id'] for a in osm['elements'] if a['type'] == 'node' and 'barrier' in a['tags']}
    points = project(ways)
    open_portal(ways, points)
    edges = select(ways, points, barriers, PERIMETER, CLASSES, set())
    edges, avenues = consolidate(edges, points, ways)
    print(f'{avenues} divided avenues merged onto their midline')
    print(f'{separate(edges, points, ways)} carriageway nodes pushed apart')
    edges, spurs = prune_spurs(edges, points, set(PORTALS))
    print(f'{spurs} dead-end stubs under {SPUR_M} m dropped')
    edges, collapsed, dropped = simplify_islets(edges, points, ways, set(PORTALS))
    print(f'{collapsed} small islets collapsed into one junction, {dropped} leftover blocks opened')
    edges, doubles = drop_doubles(edges, points, ways, set(PORTALS))
    edges, stubs = drop_stubs(edges, points, ways, set(PORTALS))
    edges, returns = drop_returns(edges, set(PORTALS))
    print(f'{doubles} streets drawn inside a wider parallel street dropped, {stubs} dead-end stubs into a street and {returns} one-way ways back dropped')
    edges, pairs = pair_up(edges, points, ways)
    print(f'{pairs} pairs of one-way streets on one line made two-way')
    rounded = round_bends(edges, points, PORTALS, PERIMETER)
    print(f'{even_rings(rounded, points, ways)} roundabout nodes evened out')
    town.align_roundabouts(rounded, points, ways)
    sampled = town.densify(rounded, points)
    # Anchor the deck at the westbound end, at its own ground: a pinned eastbound end would ramp down to it.
    anchor = np.array([points[PORTAL_IN]]).T
    xyz = town.profile(dem, points, sampled, ways, at=heights, anchor=PORTAL_IN, anchor_height=float(heights(dem, anchor[0], -anchor[1])[0]))
    print(f'{level_sides(sampled, ways, xyz)} street samples brought level with the street beside them')
    decked = {n for e in sampled if layer(ways[e.way]['tags']) for n in (e.a, e.b)}
    before = {n: y for n, (_, y, _) in xyz.items()}
    scenery = features(ways, points)
    # Each solve shows where a ramp needs its own height; the roads beside it make room there, and the next solve uses it.
    for _ in range(SPACINGS):
        solved = dict(xyz)
        surface = street_level(heights, dem, {n: p for n, p in xyz.items() if n not in decked})
        bridges, lifted, steep = structures(sampled, ways, solved, dug(surface, scenery))
        print(f'{clear_sides(sampled, ways, xyz, solved, lifted)} street samples moved sideways off roads at another height')
    xyz = {n: (x, solved[n][1], z) for n, (x, _, z) in xyz.items()}
    print(f'{len(steep)} structures need ramps beyond their own length', *steep[:8], sep='\n  ')
    print(f'{level_mouths(sampled, ways, xyz)} side streets kept level across the street they meet')
    print(f'{round_breaks(sampled, xyz, set(PORTALS))} street samples moved to round sudden changes of grade')
    # A ramp that barely moved still carries the ground: left out, a street in a shallow dip looked like a trench.
    kept = {n for n in lifted - decked if abs(xyz[n][1] - before[n]) < 100}
    graded = street_level(heights, dem, {n: p for n, p in xyz.items() if n not in lifted or n in kept})
    sampled, moved, seams = assign_levels(sampled, ways, xyz, lifted, graded, heights)
    print(f'{moved} samples moved to another level, {seams} level changes')
    seam = min(xyz) - 1
    # The SP-070 lead's ground is flat 0 past the portal edge: ease into it as the SP-070 pack eases out at its own edge.
    def edge_ground(d: geo.Dem, x: np.ndarray, z: np.ndarray) -> np.ndarray:
        w = np.clip((CUT_X - x) / EDGE_BLEND_M, 0, 1)
        return graded(d, x, z) * w * w * (3 - 2 * w)
    tiles = town.terrain(dem, town.partition(sampled, xyz, set(), seam), PERIMETER, at=edge_ground)
    # The SP-070 lead owns the ground beyond the portal edge.
    check(not any(t['roads'] for (i, _), t in tiles.items() if i > 0), 'streets beyond the portal edge')
    tiles = {key: t for key, t in tiles.items() if key[0] <= 0}
    fields = ('name', 'ref', 'highway', 'surface', 'bridge', 'tunnel', 'layer', 'junction', 'maxspeed')
    streets, inferred = {}, 0
    for wid, _, _, one_way in sampled:
        if wid in streets:
            continue
        tags = ways[wid]['tags']
        count, guess = lanes(tags, one_way)
        inferred += guess
        streets[wid] = {k: tags[k] for k in fields if k in tags}
        streets[wid].update(oneWay=one_way, lanes=count, inferredLanes=guess)
        if layer(tags):
            streets[wid]['level'] = layer(tags)
    files = {f't_{i}_{j}.json': geo.dump(t) for (i, j), t in tiles.items()}
    sizes = {name: len(gzip.compress(body, mtime=0)) for name, body in files.items()}
    manifest = dict(version=1, place=PLACE, edgeCount=len(edges), sources=sources,
                    credits=['© OpenStreetMap contributors (ODbL)', 'Mapzen Terrain Tiles / AWS Open Data (Terrarium)'],
                    transform=dict(epsg=31983, utmOrigin=[EAST, NORTH], altitudeOffsetM=alt, localAxes=['east', 'up', 'south']),
                    access=[dict(node=PORTAL, ref='SP-070'), dict(node=PORTAL_IN, ref='SP-070')], pois=pois(), roads=streets, features=scenery,
                    roadColumns=['way', 'from', 'to', 'x1', 'y1', 'z1', 'x2', 'y2', 'z2'], coordinateUnit='cm',
                    terrain=dict(stepM=STEP, unit='dm', cols=geo.GRID_COLS, rows=geo.GRID_ROWS),
                    tiles=[dict(i=i, j=j, gzipBytes=sizes[f't_{i}_{j}.json']) for i, j in tiles])
    files['manifest.json'] = geo.dump(manifest)
    total = sum(sizes.values()) + len(gzip.compress(files['manifest.json'], mtime=0))
    verify(manifest, tiles, [e for e in sampled])
    check(max(sizes.values()) <= 65536 and total <= 8 * 1024 * 1024, 'download budget')
    OUT.mkdir(parents=True, exist_ok=True)
    for name, body in files.items():
        (OUT / name).write_bytes(body)
    for path in OUT.glob('t_*_*.json'):
        if path.name not in files:
            path.unlink()
    print(f'{len(tiles)} tiles, gzip {min(sizes.values())}–{max(sizes.values())} bytes/tile, {total} bytes total')
    print(f"{bridges['chains']} bridge/tunnel chains grade-separated, "
          f'{inferred}/{len(streets)} ways with inferred lanes')


if __name__ == '__main__':
    main()
