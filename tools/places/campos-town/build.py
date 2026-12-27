import argparse
import gzip
import hashlib
import json
import subprocess
import math
import sys
import urllib.parse
from collections import defaultdict
from pathlib import Path

import numpy as np

from avenues import CAPIVARI, avenue_network
from street_approaches import BAUMGART_LINK, TURNAROUND, approaches, open_return
from block_grading import grade_blocks
from earthworks import envelope, fit_banks
from terraces import girardi_frontage, place_terraces
from street_bends import round_bends
from street_cleanup import align_streets, join_streets, retired_ways
from vidal_access import agripino_bend, vidal_crossing, vidal_frontage, yamaguchi_median
from through_streets import adhemar_access, irineu_junction
from street_links import street_links
from street_profile import junction_limits, smooth_deck
from leftovers import tidy
from neighborhood import monte_rosa, neighborhood_crossings
from network import APPROACH, JOIN, PERIMETER, PORTAL, Edge, Point, inside, select

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sp070 import build as geo

CACHE = geo.CACHE / 'campos-town/overpass.json'
OUT = geo.ROOT / 'public/assets/places/campos-town/v1'
MOUNTAIN = geo.ROOT / 'src/app/services/challenges/mountain'
QUERY = ('[out:json][timeout:90][bbox:-22.785,-45.641,-22.686,-45.526];'
         '(way[highway];way[leisure~"^(park|garden|recreation_ground)$"];way[place=square];'
         'way[waterway];way[natural=water];way[railway=rail];node[place];node[barrier];'
         'node[tourism=attraction];node[amenity=fuel];);out body geom;')
W, H, STEP = geo.TILE_W, geo.TILE_H, geo.STEP_M
Tile = tuple[int, int]
XYZ = tuple[int, int, int]


def source(fetch: bool) -> tuple[dict, geo.Dem, dict]:
    geo.ensure(CACHE, fetch, geo.OVERPASS_URL, urllib.parse.urlencode({'data': QUERY}).encode(), geo.validate_overpass)
    raw = CACHE.read_bytes()
    osm = json.loads(raw)
    if 'remark' in osm:
        raise ValueError(osm['remark'])
    paths = {(x, y): geo.DEM_CACHE / str(x) / f'{y}.png' for x in range(6114, 6121) for y in range(9252, 9258)}
    digest = hashlib.sha256()
    for (x, y), path in paths.items():
        geo.ensure(path, fetch, geo.DEM_URL.format(x=x, y=y), None, geo.validate_png)
        digest.update(path.read_bytes())
    return osm, geo.Dem((6114, 6120, 9252, 9257), paths), dict(
        query=QUERY, overpassSha256=hashlib.sha256(raw).hexdigest(), demSha256=digest.hexdigest(),
        demZoom=geo.DEM_ZOOM, osmDate=osm['osm3s']['timestamp_osm_base'])


def anchor() -> tuple[float, float, float]:
    down, up = [json.loads((MOUNTAIN / f'{name}.geojson.json').read_bytes()) for name in ('sp123', 'sp123-up')]
    start = down['geometry']['coordinates'][0]
    if down['properties']['startKm'] != 46 or up['properties']['endKm'] != 46 or up['geometry']['coordinates'][-1] != start:
        raise ValueError('SP-123 km 46 endpoints disagree')
    return tuple(start)


EAST, NORTH, ALT = anchor()


def project(ways: dict[int, dict]) -> dict[int, Point]:
    coords = {n: (p['lat'], p['lon']) for w in ways.values() for n, p in zip(w['nodes'], w['geometry'])}
    east, north = geo.utm_forward(*np.array(list(coords.values())).T)
    points = dict(zip(coords, zip((east - EAST).tolist(), (north - NORTH).tolist())))
    nodes = ways[APPROACH]['nodes']
    a, b = nodes[-2:]
    if b != JOIN or math.dist(points[a], (0, 0)) + math.dist(points[b], (0, 0)) - math.dist(points[a], points[b]) > 0.001:
        raise ValueError('Survey no longer intersects the SP-123 endpoint')
    points[PORTAL] = (0., 0.)
    return points


def heights(dem: geo.Dem, x: np.ndarray, z: np.ndarray) -> np.ndarray:
    return dem.sample(*geo.utm_inverse(EAST + x, NORTH - z)) - ALT


def align_roundabouts(edges: list[Edge], points: dict[int, Point], ways: dict) -> None:
    rings = defaultdict(list)
    for e in edges:
        if e.way > 0 and ways[e.way]['tags'].get('junction') == 'roundabout':
            rings[e.way].append(e)
    for ring in rings.values():
        nodes = [e.a for e in ring]
        if len(nodes) < 6 or set(nodes) != {e.b for e in ring}:
            continue
        samples = np.array([points[n] for n in nodes])
        origin = samples.mean(axis=0)
        offsets = samples - origin
        matrix = np.column_stack((2*offsets, np.ones(len(nodes))))
        center = origin + np.linalg.lstsq(matrix, (offsets**2).sum(axis=1), rcond=None)[0][:2]
        radii = np.linalg.norm(samples - center, axis=1)
        if np.ptp(radii) > 1:
            continue
        for n, sample, radius in zip(nodes, samples, radii):
            points[n] = tuple(center + (sample - center) * (radii.mean() / radius))


def densify(edges: list[Edge], points: dict[int, Point]) -> list[Edge]:
    result = []
    sample = min(points) - 1
    for wid, a, b, direction in edges:
        x, y = points[a]
        u, v = points[b]
        count = math.ceil(math.hypot(u-x, v-y) / STEP)
        start = a
        for index in range(1, count):
            points[sample] = (x + (u-x)*index/count, y + (v-y)*index/count)
            result.append(Edge(wid, start, sample, direction))
            start = sample
            sample -= 1
        result.append(Edge(wid, start, b, direction))
    return result


def profile(dem: geo.Dem, points: dict[int, Point], edges: list[Edge], ways: dict, at=None, anchor=PORTAL, anchor_height=0.) -> dict[int, XYZ]:
    graph = defaultdict(list)
    for _, a, b, _ in edges:
        limit = math.dist(points[a], points[b]) * geo.SLOPE_MAX
        graph[a].append((b, limit))
        graph[b].append((a, limit))
    x, north = np.array([points[n] for n in graph]).T
    raw = dict(zip(graph, (at or heights)(dem, x, -north).tolist()))
    raw[anchor] = anchor_height

    def constrained(limits: dict[int, list[tuple[int, float]]]) -> dict[int, float]:
        low, high = envelope(raw, 1, limits), envelope(raw, -1, limits)
        offset = low[anchor] - high[anchor] - 2 * anchor_height
        return {n: (low[n] - high[n] - offset) / 2 for n in graph}

    raw = smooth_deck(graph, constrained(graph), anchor)
    limits = junction_limits(graph, geo.SLOPE_MAX, points)
    raw = smooth_deck(graph, constrained(limits), anchor, iterations=6)
    deck = fit_banks(graph, limits, constrained(graph), points, edges, ways, geo.SLOPE_MAX, anchor, anchor_height)
    return {n: (round(px * 100), round(deck[n] * 100), round(-py * 100))
            for n, px, py in zip(graph, x, north)}


def tile(x: float, z: float) -> Tile:
    return math.floor(x / W + .5), math.floor(z / H + .5)


def split(a: XYZ, b: XYZ) -> list[XYZ]:
    cuts = {0., 1.}
    for start, end, size in [(a[0], b[0], W * 100), (a[2], b[2], H * 100)]:
        lo, hi = sorted((start, end))
        first = (lo + size // 2) // size * size + size // 2
        cuts.update((boundary - start) / (end - start) for boundary in range(first, hi, size))
    return list(dict.fromkeys(tuple(round(p + t * (q - p)) for p, q in zip(a, b)) for t in sorted(cuts)))


def partition(edges: list[Edge], xyz: dict[int, XYZ], skip: set[int], seam: int) -> dict[Tile, list]:
    pieces = defaultdict(list)
    for wid, a, b, _ in edges:
        path = split(xyz[a], xyz[b])
        # Reserve seam IDs on removed streets to keep unrelated tiles stable.
        if wid in skip:
            seam -= len(path) - 2
            continue
        start = a
        for u, v in zip(path, path[1:]):
            key = tile((u[0] + v[0]) / 200, (u[2] + v[2]) / 200)
            end = b if v == path[-1] else seam
            if end == seam:
                seam -= 1
            pieces[key].append([wid, start, end, *u, *v])
            start = end
    return pieces


def terrain(dem: geo.Dem, pieces: dict[Tile, list], perimeter=PERIMETER, at=None) -> dict[Tile, dict]:
    keys = set(pieces)
    bounds = [tile(x, -y) for x, y in perimeter]
    for i in range(min(x for x, _ in bounds), max(x for x, _ in bounds) + 1):
        for j in range(min(z for _, z in bounds), max(z for _, z in bounds) + 1):
            if any(inside((i*W + dx, -j*H + dy), perimeter) for dx in (-W/2, 0, W/2) for dy in (-H/2, 0, H/2)):
                keys.add((i, j))
    for rows in pieces.values():
        for row in rows:
            for x, z in [(row[3], row[5]), (row[6], row[8])]:
                keys.update(tile(x / 100 + dx, z / 100 + dz) for dx in (-100, 100) for dz in (-100, 100))
    tiles = {}
    for i, j in sorted(keys):
        x, z = i * W - W // 2, j * H - H // 2
        dz, dx = np.mgrid[0:H+1:STEP, 0:W+1:STEP]
        grid = np.rint((at or heights)(dem, x + dx, z + dz) * 10).astype(int)
        tiles[i, j] = dict(i=i, j=j, minX=x, minZ=z, h=grid.ravel().tolist(), roads=pieces.get((i, j), []))
    return tiles


def landmarks(ways: dict[int, dict], points: dict[int, Point]) -> list[dict]:
    features = []
    for wid, way in ways.items():
        t = way['tags']
        kind = t.get('waterway') or t.get('leisure') or t.get('natural') or t.get('place') or t.get('railway')
        if not kind or 'highway' in t:
            continue
        path = [points[n] for n in way['nodes']]
        if any(inside(p) for p in path):
            features.append(dict(id=wid, kind=kind, name=t.get('name'), p=[v for x, y in path for v in (round(x*100), round(-y*100))]))
    return features


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--fetch', action='store_true')
    args = parser.parse_args()
    osm, dem, sources = source(args.fetch)
    ways = {w['id']: w for w in osm['elements'] if w['type'] == 'way'}
    barriers = {a['id'] for a in osm['elements'] if a['type'] == 'node' and 'barrier' in a['tags']}
    points = project(ways)
    edges = select(ways, points, barriers)
    nodes = sorted({n for edge in edges for n in (edge.a, edge.b)})
    x, north = np.array([points[n] for n in nodes]).T
    levels = dict(zip(nodes, heights(dem, x, -north).tolist()))
    def terrain_profile(path: list[Point]) -> np.ndarray:
        east, north = np.array(path).T
        return heights(dem, east, -north)

    edges = street_links(edges, ways, points, levels, barriers, terrain_profile)
    edges = avenue_network(edges, points)
    apex = points[8099244578]
    rounded = round_bends(edges, points)
    align_roundabouts(rounded, points, ways)
    sampled = densify(rounded, points)
    irineu_junction(sampled, points)
    agripino_bend(sampled, points, apex)
    xyz = profile(dem, points, sampled, ways)
    # Keep survey elevations and sample IDs stable when retiring redundant loops.
    katzenstein = {266394059, 266394068, 270272803}
    benedito_freitas = {384278002, 742733100, 976560516}
    link, = {e.way for e in edges if e.way < 0 and 3875784628 in (e.a, e.b)}
    codorna_link, = {e.way for e in edges if e.way < 0 and 2734763730 in (e.a, e.b)}
    retired = {268120261, codorna_link} | katzenstein | benedito_freitas | {384277998, link}
    edges = [e for e in edges if e.way not in retired]
    sampled = [e for e in sampled if e.way not in retired]
    edges = [e for e in edges if e.way != TURNAROUND] + [BAUMGART_LINK]
    open_return(sampled, xyz)
    approaches(sampled, xyz)
    adhemar_access(sampled, xyz)
    vidal_crossing(sampled, xyz)
    yamaguchi_median(sampled, xyz)
    skip = retired_ways(edges)
    edges = join_streets([e for e in edges if e.way not in skip])
    sampled = join_streets(sampled)
    align_streets([e for e in sampled if e.way not in skip], xyz)
    seam = min(xyz) - 1
    sampled = neighborhood_crossings(sampled, xyz)
    monte_rosa(sampled, xyz)
    fields = ('name', 'ref', 'highway', 'surface', 'bridge', 'tunnel', 'layer', 'junction', 'maxspeed')
    streets = {}
    for wid, _, _, one_way in edges:
        if wid < 0:
            streets[wid] = dict(highway="residential", oneWay=False, lanes=2, inferredLanes=True, connector=True)
            continue
        if wid in streets:
            continue
        tags = ways[wid]['tags']
        streets[wid] = {k: tags[k] for k in fields if k in tags}
        streets[wid].update(oneWay=one_way, lanes=1 if one_way else 2, inferredLanes='lanes' not in tags)
    sampled = tidy([e for e in sampled if e.way not in skip], xyz, streets)
    used = {e.way for e in sampled}
    streets = {wid: street for wid, street in streets.items() if wid in used}
    tiles = terrain(dem, partition(sampled, xyz, set(), seam))
    girardi_frontage(tiles, tile)
    vidal_frontage(tiles, tile)
    place_terraces(tiles, streets, ways, points, barriers, tile, terrain_profile)
    features = landmarks(ways, points)
    graded = grade_blocks(tiles, streets, features, STEP, geo.GRID_ROWS, geo.GRID_COLS)
    place_terraces(tiles, streets, ways, points, barriers, tile, graded)
    place_terraces(tiles, streets, ways, points, barriers, tile, graded, infill=True)
    for courtyard, options in ((False, {}), (True, {}), (True, dict(cut=True)), (True, dict(interior=True))):
        original = [len(t.get("terraces", [])) for t in tiles.values()]
        place_terraces(tiles, streets, ways, points, barriers, tile, graded, infill=True, compact=True, courtyard=courtyard, **options)
        manifest = dict(version=1, place="campos-town", roads=streets, features=features, capivariAxis=CAPIVARI, transform=dict(altitudeOffsetM=ALT))
        rows = list(tiles.values())
        reviews = [False, True] if courtyard else [False]
        for review in reviews:
            payload = json.dumps(dict(manifest=manifest, tiles=rows, original=original, review=review, keep=bool(options))).encode()
            rejected = json.loads(subprocess.check_output(["node", str(Path(__file__).with_name("filter-infill.cjs"))], input=payload))
            for i, j in sorted(rejected, reverse=True):
                rows[i]["terraces"].pop(j)
            # Dropping a lot reshapes the ground of its neighbors.
            if options and review and rejected:
                reviews.append(True)
    files = {f't_{i}_{j}.json': geo.dump(t) for (i, j), t in tiles.items()}
    sizes = {name: len(gzip.compress(body, mtime=0)) for name, body in files.items()}
    samples = len({n for e in sampled for n in (e.a,e.b) if n < 0})
    edge_count = len(sampled) - samples
    manifest = dict(version=1, place='campos-town', edgeCount=edge_count, sampleCount=samples, sources=sources,
                    credits=['© OpenStreetMap contributors (ODbL)', 'Mapzen Terrain Tiles / AWS Open Data (Terrarium)', 'DER-SP (CC BY 4.0)'],
                    transform=dict(epsg=31983, utmOrigin=[EAST, NORTH], altitudeOffsetM=ALT, localAxes=['east', 'up', 'south']),
                    access=[dict(node=PORTAL, ref='SP-123', km=46)], roads=streets, capivariAxis=CAPIVARI, features=features,
                    roadColumns=['way', 'from', 'to', 'x1', 'y1', 'z1', 'x2', 'y2', 'z2'], coordinateUnit='cm',
                    terrain=dict(stepM=STEP, unit='dm', cols=geo.GRID_COLS, rows=geo.GRID_ROWS),
                    tiles=[dict(i=i, j=j, gzipBytes=sizes[f't_{i}_{j}.json']) for i, j in tiles])
    files['manifest.json'] = geo.dump(manifest)
    total = sum(sizes.values()) + len(gzip.compress(files['manifest.json'], mtime=0))
    if max(sizes.values()) > 32768 or total > 2 * 1024 * 1024:
        raise ValueError('Town download budget exceeded')
    from validate import verify
    verify(manifest, tiles, edge_count)
    OUT.mkdir(parents=True, exist_ok=True)
    for name, body in files.items():
        (OUT / name).write_bytes(body)
    for path in OUT.glob('t_*_*.json'):
        if path.name not in files:
            path.unlink()
    print(f'{len(tiles)} tiles, gzip {min(sizes.values())}–{max(sizes.values())} bytes/tile, {total} bytes total')
    print(f"{sum(s['inferredLanes'] for s in streets.values())}/{len(streets)} ways with inferred lane count")


if __name__ == '__main__':
    main()
