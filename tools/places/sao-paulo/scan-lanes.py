"""One-way roads whose lanes share one place: python3 scan-lanes.py [rows] [pack]

A lane needs more than a car's width to the nearest lane of the next road. Lanes of opposite roads that share a place meet
head on; those of one direction make two cars drive in one spot, which is right only where a ramp merges. Exits 1 when
opposite lanes share more than 100 m."""
import glob, json, math, sys
from collections import defaultdict
from pathlib import Path

LANE_M, CAR_M, LEVEL_M, PARALLEL, CELL_M = 5.94, 2.4, 1.5, .9, 40

rows = int(sys.argv[1]) if len(sys.argv) > 1 else 8
pack = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parents[3] / 'public/assets/places/sao-paulo/v1'
roads = json.loads((pack / 'manifest.json').read_text())['roads']
edges = {(way, a, b): [v / 100 for v in ends] for tile in glob.glob(str(pack / 't_*.json'))
         for way, a, b, *ends in json.loads(Path(tile).read_text())['roads'] if roads[str(way)]['oneWay']}
cell = lambda e: (math.floor((e[0] + e[3]) / 2 / CELL_M), math.floor((e[2] + e[5]) / 2 / CELL_M))
lanes = lambda way: [(k - (roads[str(way)]['lanes'] - 1) / 2) * LANE_M for k in range(roads[str(way)]['lanes'])]
grid = defaultdict(list)
for key, ends in edges.items():
    grid[cell(ends)].append(key)

shared = {'opposite': defaultdict(list), 'same way': defaultdict(list)}
for key, (x, y, z, u, v, w) in edges.items():
    size = math.hypot(u - x, w - z)
    if size < 1:
        continue
    tx, tz, mx, my, mz = (u - x) / size, (w - z) / size, (x + u) / 2, (y + v) / 2, (z + w) / 2
    i, j = cell(edges[key])
    nearest = {'opposite': math.inf, 'same way': math.inf}
    for other in (o for a in (-1, 0, 1) for b in (-1, 0, 1) for o in grid.get((i + a, j + b), ())):
        if {key[1], key[2]} & {other[1], other[2]}:
            continue
        a, b, c, d, e, f = edges[other]
        run = math.hypot(d - a, f - c)
        turn = ((d - a) * tx + (f - c) * tz) / run if run >= 1 else 0
        k = ((mx - a) * (d - a) + (mz - c) * (f - c)) / run ** 2 if turn else -1
        if abs(turn) < PARALLEL or not 0 <= k <= 1 or abs(b + k * (e - b) - my) > LEVEL_M:
            continue
        side = (c + k * (f - c) - mz) * tx - (a + k * (d - a) - mx) * tz
        kind = 'same way' if turn > 0 else 'opposite'
        nearest[kind] = min(nearest[kind], *(abs(side - p - q) for p in lanes(key[0]) for q in lanes(other[0])))
    for kind, gap in nearest.items():
        if gap < CAR_M:
            shared[kind][roads[str(key[0])].get('name', '-')].append((gap, round(mx), round(mz), size))

total = {kind: sum(size for spots in names.values() for *_, size in spots) for kind, names in shared.items()}
for kind, names in shared.items():
    print(f'{kind}: {total[kind]:.0f} m of road with a lane less than {CAR_M} m from a lane of the next road')
    for name, spots in sorted(names.items(), key=lambda item: -sum(s[3] for s in item[1]))[:rows]:
        gap, x, z, _ = min(spots)
        print(f'  {sum(s[3] for s in spots):.0f} m {name}, {gap:.1f} m at {x},{z}')
sys.exit(total['opposite'] > 100)
