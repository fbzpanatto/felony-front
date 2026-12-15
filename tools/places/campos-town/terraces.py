from collections import defaultdict
from math import dist, hypot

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


def place_terraces(tiles, streets, ways, points, barriers, tile_at, terrain):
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

    banks = defaultdict(list)
    candidates = []
    for tile in tiles.values():
        for x, _, z, *_ in tile.get('terraces', []):
            exclude((x/100,-z/100), (x/100,-z/100), 32)
        for way, _, _, x, y, z, u, v, w in tile['roads']:
            road = streets[way]
            a, b = (x/100, -z/100), (u/100, -w/100)
            local = road['highway'] in ('residential', 'living_street', 'unclassified')
            setback = 22 if local else 29
            exclude(a, b, setback)
            for cell in cells(a, b, setback + 26):
                banks[cell].append((a, b, y/100, v/100, setback))
            run = dist(a, b)
            if not local or road.get('bridge') or road.get('tunnel') or road.get('connector'):
                continue
            if run < 5 or abs(y-v) > run * 7:
                continue
            for side in (-1, 1):
                dx, dy = (b[1]-a[1])*side/run, (a[0]-b[0])*side/run
                p = (a[0]+b[0])/2 + 23*dx, (a[1]+b[1])/2 + 23*dy
                if hypot(*p) < 190 or not inside(p):
                    continue
                cell = next(cells(p,p,0))
                if any(dist(p,project(p,start,end)) < r for start,end,r in blocked[cell]):
                    continue
                if any(inside(p,polygon) for polygon in reserves[cell]):
                    continue
                candidates.append((p, (y+v)/200, way, dx, dy))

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

    count = 0
    for ((x,n), level, way, dx, dy), samples in zip(candidates, heights):
        p = x,n
        if not (abs(samples[0]-level) <= 2 and abs(samples-level).max() <= 4):
            continue
        cell = next(cells(p,p,0))
        if any(dist(p,project(p,a,b)) < r for a,b,r in blocked[cell]):
            continue
        owner = tiles.get(tile_at(x,-n))
        if not owner:
            continue
        height = level + max(-.6, min(.6, (samples[0]-level)*.4))
        if not fits(p, height, cell):
            continue
        owner.setdefault('terraces', []).append([round(x*100),round(height*100),round(-n*100),
                                                way,round(-dx*1000),round(dy*1000)])
        exclude(p, p, 32)
        count += 1
    print(f'{count} residential terrace anchors')
