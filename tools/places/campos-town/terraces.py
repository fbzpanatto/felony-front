import json
import subprocess
from collections import defaultdict
from pathlib import Path
from math import ceil, dist, hypot

from avenues import CAPIVARI
from link_geometry import project
from network import inside
from street_links import cells, protected


def girardi_frontage(tiles, tile_at):
    """Face the former Katzenstein loop lots toward Avenida Frei Orestes Girardi."""
    stations = {-224200, -227300, -230400, -234900}
    for tile in tiles.values():
        for way, _, _, x, y, z, u, v, w in tile['roads']:
            if way != 268472873:
                continue
            for station in sorted(stations):
                if not z <= station < w:
                    continue
                t = (station-z)/(w-z)
                length = hypot(u-x, w-z)
                fx, fz = (w-z)/length, (x-u)/length
                a, b = round(x+t*(u-x)-2300*fx), round(station-2300*fz)
                owner = tiles[tile_at(a/100, b/100)]
                owner.setdefault('terraces', []).append([a, round(y+t*(v-y)), b, way, round(fx*1000), round(fz*1000)])
                stations.remove(station)
    if stations:
        raise ValueError('Recheck Girardi frontage against the street survey')


def place_terraces(tiles, streets, ways, points, barriers, tile_at, terrain, *, infill=False, compact=False, courtyard=False, cut=False, interior=False):
    """Store one survey anchor per buildable bench. No extra terrain grid."""
    blocked, reserves = defaultdict(list), defaultdict(list)

    def exclude(a, b, radius):
        for cell in cells(a, b, radius):
            blocked[cell].append((a, b, radius))

    for n in barriers & points.keys():
        exclude(points[n], points[n], 16)
    for way in ways.values():
        tags = way['tags']
        if not (protected(tags) or tags.get('access') == 'private'):
            continue
        path = [points[n] for n in way['nodes']]
        for a, b in zip(path, path[1:]):
            exclude(a, b, 24 if tags.get('waterway') == 'river' else 19)
        if len(path) >= 4 and path[0] == path[-1]:
            x, y = zip(*path)
            for cell in cells((min(x), min(y)), (max(x), max(y)), 0):
                reserves[cell].append(path)

    if infill:
        for x, n, radius in [(1439,1116,30), (2004,2474,30), (1069,2201,26), (4203,3597,50)]:
            exclude((x,n), (x,n), radius)

    neighbors = defaultdict(list)

    def reserve(p, level, dx, dy):
        if not compact:
            exclude(p, p, 32)
            return
        for cell in cells(p, p, 32):
            neighbors[cell].append((p, level, dx, dy))

    if compact:
        for x, n in [(2006,1322), (4873,4426), (1835,2476), (-1358,2019), (1449,1948), (2584,84)]:
            exclude((x,n), (x,n), 32)

    banks = defaultdict(list)
    paved = {(round(x/1500), round(-z/1500)) for t in tiles.values() for r in t['roads'] for x, z in ((r[3], r[5]), (r[6], r[8]))}
    candidates = []
    last = None
    for tile in tiles.values():
        for x, y, z, _, fx, fz, *_ in tile.get('terraces', []):
            reserve((x/100,-z/100), y/100, -fx/1000, fz/1000)
        for way, _, _, x, y, z, u, v, w in tile['roads']:
            road = streets[way]
            a, b = (x/100, -z/100), (u/100, -w/100)
            local = road['highway'] in ('residential', 'living_street', 'unclassified')
            avenue = road['highway'] in ('secondary', 'tertiary', 'primary')
            wide = way in (*CAPIVARI, 266394049, 229002381, 258848031, 268467817)
            setback = 22 if local or (infill and avenue and not wide) else 29
            if compact and local and not wide:
                setback = 20
            exclude(a, b, setback)
            for cell in cells(a, b, setback + 26):
                banks[cell].append((a, b, y/100, v/100, setback))
            run = dist(a, b)
            if not local and not (infill and avenue and (cut or not road['oneWay'])):
                continue
            if road.get('bridge') or road.get('tunnel') or road.get('connector'):
                continue
            if run < (1 if compact else 2 if infill else 5) or abs(y-v) > run * (12 if compact else 10 if infill else 7):
                continue
            reach = 29.5 if wide and not local else 23
            for side in (-1, 1):
                dx, dy = (b[1]-a[1])*side/run, (a[0]-b[0])*side/run
                steps = 1 if interior or not compact else ceil(run/3)
                for k in range(steps):
                    t = (k+.5)/steps
                    x, n = a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t
                    offsets = (23,21,25) if compact and local and not wide else (reach,)
                    if courtyard:
                        offsets = (24,27,22,28.5,21) if local and not wide else (reach,reach+2)
                    if interior:
                        offsets = range(40, 100, 3)
                    for offset in offsets:
                        p = x+offset*dx, n+offset*dy
                        # Homes behind the first row belong to blocks. Open hillsides keep their woodland.
                        if interior and not any((round((p[0]+d*dx)/15), round((p[1]+d*dy)/15)) in paved for d in range(15, 105, 7)):
                            continue
                        if hypot(*p) < 190 or not inside(p):
                            continue
                        cell = next(cells(p,p,0))
                        if last and dist(p,project(p,last[0],last[1])) < last[2]:
                            continue
                        last = next((s for s in blocked[cell] if dist(p,project(p,s[0],s[1])) < s[2]), None)
                        if last:
                            continue
                        if any(inside(p,polygon) for polygon in reserves[cell]):
                            continue
                        candidates.append((p, (y+(v-y)*t)/100, way, dx, dy))

    if not candidates:
        return
    probes = [(0,0), (13,0), (-13,0), (0,13), (0,-13)]
    heights = terrain([(x+i,n+j) for (x,n), *_ in candidates for i,j in probes]).reshape(-1,len(probes))
    def fits(p, height, cell):
        # A second street can cut across the back of a lot even on a level survey.
        for a, b, start, end, setback in banks[cell]:
            q = project(p, a, b)
            gap = dist(p, q) - setback
            if gap > 26:
                continue
            deck = start + (end-start) * dist(a,q) / dist(a,b)
            if abs(deck-height) > 2 + .65 * gap:
                return False
        return True

    limit, outer = (3.6, 5.8) if infill else (2, 4)
    if compact:
        limit, outer = (6, 8) if courtyard else (4.5, 7)
    if cut:
        limit, outer = 9, 14
    planned = []
    for ((x,n), level, way, dx, dy), samples in zip(candidates, heights):
        p = x,n
        if interior:
            if samples[0] > 75:
                continue
            level = samples[0]
        if not (abs(samples[0]-level) <= limit and abs(samples-level).max() <= outer):
            continue
        cell = next(cells(p,p,0))
        if any(dist(p,project(p,a,b)) < r for a,b,r in blocked[cell]):
            continue
        if compact:
            spacing = 17 if streets[way]['highway'] == 'residential' else 20
            if courtyard:
                spacing = 13.5
            if interior:
                spacing = 15.5
            if any(dist(p, q) < (min(32, spacing + abs(level-h)) if interior or dx*u+dy*v > .92 else (20 if courtyard else 26))
                   for q, h, u, v in neighbors[cell]):
                continue
        owner = tiles.get(tile_at(x,-n))
        if not owner:
            continue
        height = level + max(-.6, min(.6, (samples[0]-level)*.4))
        if not fits(p, height, cell):
            continue
        site = [round(x*100), round(height*100), round(-n*100), way, round(-dx*1000), round(dy*1000)]
        if courtyard:
            site.append(14 if interior else 15)
        planned.append((owner, site))
        reserve(p, height, dx, dy)
    valid = [True] * len(planned)
    if infill and not interior:
        payload = dict(roads=streets, capivariAxis=CAPIVARI, tiles=list(tiles.values()), sites=[s for _, s in planned])
        check = Path(__file__).with_name('filter-frontages.cjs')
        valid = json.loads(subprocess.check_output(['node', str(check)], input=json.dumps(payload).encode()))
    for (owner, site), connected in zip(planned, valid, strict=True):
        if connected:
            owner.setdefault('terraces', []).append(site)
    count = sum(valid)
    print(f'{count} terrace anchors (infill={infill})')
