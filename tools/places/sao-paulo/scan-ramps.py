"""Where the pavements of two roads overlap at different heights, on any level: python3 scan-ramps.py [rows] [pack]

Two roads either share one surface (heights within .3 m), or are apart in plan, or pass over each other with headroom.
Every sample is measured against every road beside its middle; samples that share a node are one junction and one road is
never measured against its own next 60 m. Each row is a pair of roads: metres that overlap, deepest overlap, heights."""
import glob, json, math, sys
from collections import defaultdict
from pathlib import Path

LANE, SINGLE, KERB = 5.94, 4.755, .3
CELL_M, SAME_ROAD_M, PARALLEL = 40, 60, .7
LEVEL_M, HEADROOM_M = .3, 4.5

pack = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parents[3] / 'public/assets/places/sao-paulo/v1'
roads = json.loads((pack / 'manifest.json').read_text())['roads']
arms, pos = defaultdict(list), {}
for tile in sorted(glob.glob(str(pack / 't_*.json'))):
    for way, a, b, x, y, z, u, v, w in json.loads(Path(tile).read_text())['roads']:
        pos[a], pos[b] = (x / 100, z / 100, y / 100), (u / 100, w / 100, v / 100)
        arms[a].append((way, a, b))
        arms[b].append((way, a, b))
arms = {node: sorted(set(links)) for node, links in arms.items()}
edges = sorted({edge for links in arms.values() for edge in links})
size = {edge: math.dist(pos[edge[1]][:2], pos[edge[2]][:2]) for edge in edges}


def level(way):
    return roads[str(way)].get('level', 0) or 0


def half(way):
    road = roads[str(way)]
    if road['oneWay'] and road['lanes'] < 2:
        return SINGLE
    return LANE * max(2, road['lanes']) / 2 + KERB


# Each sample's road from junction to junction, and its place along it.
road = {}
for first in edges:
    if first in road:
        continue
    road[first] = first, 0.
    for end in (2, 1):
        node, edge, run = first[end], first, 0.
        while len(arms[node]) == 2:
            onward = arms[node][arms[node][0] == edge]
            if onward in road:
                break
            run += (size[edge] + size[onward]) / 2
            road[onward] = first, run if end == 2 else -run
            node, edge = onward[2] if onward[1] == node else onward[1], onward

grid = defaultdict(list)
for edge in edges:
    (x, z, _), (u, w, _) = pos[edge[1]], pos[edge[2]]
    for i in range(math.floor(min(x, u) / CELL_M), math.floor(max(x, u) / CELL_M) + 1):
        for j in range(math.floor(min(z, w) / CELL_M), math.floor(max(z, w) / CELL_M) + 1):
            grid[i, j].append((edge, x, z, u - x, w - z, half(edge[0])))


def overlaps(edge):
    """Roads whose pavement overlaps the middle of a sample at another height: how far, their rise over it, how parallel."""
    (x, z, y), (u, w, v) = pos[edge[1]], pos[edge[2]]
    mx, mz, reach, (own, place) = (x + u) / 2, (z + w) / 2, half(edge[0]), road[edge]
    found = {}
    i, j = math.floor(mx / CELL_M), math.floor(mz / CELL_M)
    for other, ax, az, dx, dz, wide in {o for a in (-1, 0, 1) for b in (-1, 0, 1) for o in grid.get((i + a, j + b), ())}:
        span = dx * dx + dz * dz
        t = ((mx - ax) * dx + (mz - az) * dz) / (span or 1)
        if not span or not -.05 <= t <= 1.05 or {edge[1], edge[2]} & {other[1], other[2]}:
            continue
        over = reach + wide - math.hypot(mx - ax - t * dx, mz - az - t * dz)
        rise = pos[other[1]][2] * (1 - t) + pos[other[2]][2] * t - (y + v) / 2
        name, along = road[other]
        if over <= 0 or not LEVEL_M < abs(rise) < HEADROOM_M or name == own and abs(along - place) < SAME_ROAD_M:
            continue
        if name not in found or over > found[name][0]:
            found[name] = over, rise, abs((u - x) * dx + (w - z) * dz) / (size[edge] * math.sqrt(span)), other
    return found


pairs, total, beside, steep = defaultdict(list), 0., 0., 0.
for edge in edges:
    if not size[edge]:
        continue
    found = overlaps(edge)
    total += size[edge] if found else 0
    beside += size[edge] if any(along > PARALLEL for _, _, along, _ in found.values()) else 0
    steep += size[edge] if any(abs(rise) > 1 for _, rise, _, _ in found.values()) else 0
    for name, (over, rise, _, other) in found.items():
        pairs[tuple(sorted((road[edge][0], name)))].append((over, abs(rise), edge, other))
rows = sorted(((sum(size[edge] for edge in {hit[2] for hit in hits}), hits) for hits in pairs.values()), key=lambda row: -row[0])
print(f'{total:.0f} m of road overlap another road {LEVEL_M}–{HEADROOM_M} m higher or lower: {beside:.0f} m side by side, '
      f'{total - beside:.0f} m across; {steep:.0f} m by over 1 m of height; {len(rows)} pairs of roads')
for metres, hits in rows[:int(sys.argv[1]) if len(sys.argv) > 1 else 12]:
    over, _, edge, other = max(hits)
    (x, z, _), (u, w, _) = pos[edge[1]], pos[edge[2]]
    names = ' | '.join(f"{roads[str(way)].get('name', '-')[:30]} ({level(way)})" for way in (edge[0], other[0]))
    print(f'{metres:4.0f} m at {(x + u) / 2:.0f},{(z + w) / 2:.0f} overlap {over:4.1f} height {min(h[1] for h in hits):.1f}–{max(h[1] for h in hits):.1f} {names}')
