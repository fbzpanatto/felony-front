"""Where a road that changes level still overlaps a street of the level it leaves: python3 scan-forks.py [rows]

Game lanes are 5.9 m wide, not 3.5 m, so a tunnel or viaduct ramp starts under or over the lanes of its avenue.
Each row gives the overlap in metres and the height of the street against the ramp, every few metres from the change of level."""
import glob, json, math, sys
from collections import defaultdict
from pathlib import Path

LANE, SINGLE, KERB = 5.94, 4.755, .3
REACH_M, CELL_M = 34, 40
NEAR_M, CAR_M = .5, 4.5

pack = Path(__file__).resolve().parents[3] / 'public/assets/places/sao-paulo/v1'
roads = json.loads((pack / 'manifest.json').read_text())['roads']
edges, arms, pos = set(), defaultdict(list), {}
for tile in glob.glob(str(pack / 't_*.json')):
    for way, a, b, x, y, z, u, v, w in json.loads(Path(tile).read_text())['roads']:
        if (way, a, b) in edges:
            continue
        edges.add((way, a, b))
        pos[a], pos[b] = (x / 100, z / 100, y / 100), (u / 100, w / 100, v / 100)
        arms[a].append((way, b))
        arms[b].append((way, a))


def level(way):
    return roads[str(way)].get('level', 0) or 0


def half(way):
    road = roads[str(way)]
    if road['oneWay'] and road['lanes'] < 2:
        return SINGLE
    return LANE * max(2, road['lanes']) / 2 + KERB


grid = defaultdict(list)
for edge in edges:
    (x, z, _), (u, w, _) = pos[edge[1]], pos[edge[2]]
    for i in range(math.floor(min(x, u) / CELL_M), math.floor(max(x, u) / CELL_M) + 1):
        for j in range(math.floor(min(z, w) / CELL_M), math.floor(max(z, w) / CELL_M) + 1):
            grid[i, j].append(edge)


def overlap(node, host, skip, reach):
    """Widest overlap with a street of level `host` beside a node of the ramp, and that street's height over it."""
    x, z, y = pos[node]
    best = None
    around = {e for i in (-1, 0, 1) for j in (-1, 0, 1) for e in grid[math.floor(x / CELL_M) + i, math.floor(z / CELL_M) + j]}
    for way, a, b in around:
        if level(way) != host or skip in (a, b):
            continue
        (ax, az, ay), (bx, bz, by) = pos[a], pos[b]
        t = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 or 1)
        if not 0 <= t <= 1:
            continue
        rise = ay + t * (by - ay) - y
        over = reach + half(way) - math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az))
        if NEAR_M < abs(rise) < CAR_M and over > 0 and (best is None or over > best[0]):
            best = over, rise
    return best


rows = []
for node, links in arms.items():
    host = min((level(way) for way, _ in links), key=abs)
    for way, following in links:
        if level(way) == host:
            continue
        before, here, run = node, following, math.dist(pos[node][:2], pos[following][:2])
        profile = [(run, overlap(here, host, node, half(way)))]
        while run < REACH_M and len(arms[here]) == 2:
            onward, after = next((arm for arm in arms[here] if arm[1] != before), (None, None))
            if after is None or level(onward) == host:
                break
            run += math.dist(pos[here][:2], pos[after][:2])
            before, here = here, after
            profile.append((run, overlap(here, host, node, half(onward))))
        widest = max((p[0] for _, p in profile if p), default=0)
        if widest:
            rows.append((widest, node, way, profile))
rows.sort(key=lambda row: -row[0])
print(len(rows), 'changes of level overlap a street of the level they leave;', sum(level(row[2]) < 0 for row in rows), 'are tunnels')
for widest, node, way, profile in rows[:int(sys.argv[1]) if len(sys.argv) > 1 else 12]:
    x, z, _ = pos[node]
    steps = ' '.join(f'{run:.0f}m:{p[0]:.1f}/{p[1]:+.1f}' if p else f'{run:.0f}m:-' for run, p in profile)
    print(f"{x:.0f},{z:.0f} level {level(way)} {roads[str(way)].get('name', '-')[:34]:34s} {steps}")
