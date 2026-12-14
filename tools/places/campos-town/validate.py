import json
import math
from collections import Counter, defaultdict
from pathlib import Path

from network import APPROACH, EXTERNAL, JOIN, PORTAL, Edge, inside, round_trip

DISTRICTS = {
    'Vila Abernéssia': 2376447858,
    'Vila Jaguaribe': 2735021051,
    'Capivari': 952015663,
    'Alto da Boa Vista': 7811643539,
    'Jardim Embaixador': 4027200183,
}


def check(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def verify(manifest: dict, tiles: dict[tuple[int, int], dict], expected: int) -> None:
    terrain = manifest['terrain']
    cols, rows = terrain['cols'], terrain['rows']
    width, depth = (cols - 1) * terrain['stepM'], (rows - 1) * terrain['stepM']
    ways = {int(k): v for k, v in manifest['roads'].items()}
    nodes, edges, occurrences = {}, [], Counter()
    directions = defaultdict(list)
    length = 0.
    check(manifest['access'] == [dict(node=PORTAL, ref='SP-123', km=46)], 'Unexpected world access')
    for (i, j), tile in tiles.items():
        grid = tile['h']
        check(len(grid) == cols * rows, f'Invalid grid {i},{j}')
        if (i+1, j) in tiles:
            check(grid[cols-1::cols] == tiles[i+1, j]['h'][::cols], f'East seam {i},{j}')
        if (i, j+1) in tiles:
            check(grid[-cols:] == tiles[i, j+1]['h'][:cols], f'South seam {i},{j}')
        for wid, a, b, x, y, z, u, v, w in tile['roads']:
            check(ways[wid].get('name') not in EXTERNAL, f'External road {wid}')
            for n, p in ((a, (x, y, z)), (b, (u, v, w))):
                check(nodes.setdefault(n, p) == p, f'Road seam {n}')
                check(abs(p[0]-i*width*100) <= width*50 and abs(p[2]-j*depth*100) <= depth*50, f'Tile overflow {n}')
                check(inside((p[0]/100, -p[2]/100)), f'Outside perimeter {n}')
                occurrences[n] += 1
            run = math.hypot(u-x, w-z)
            check(0 < run <= 1002 and abs(v-y) <= .12 * run + 2, f'Invalid grade {a} to {b}')
            directions[a].append((u-x, w-z))
            directions[b].append((x-u, z-w))
            length += run / 100
            edges.append(Edge(wid, a, b, ways[wid]['oneWay']))
    connectors = {wid for wid, road in ways.items() if road.get('connector')}
    check(bool(connectors), 'Missing internal links')
    for wid in connectors:
        check(wid < 0 and not ways[wid]['oneWay'] and ways[wid]['lanes'] == 2, f'Invalid connector {wid}')
    for e in edges:
        if e.way not in connectors:
            continue
        check(occurrences[e.a] in (2,3) and occurrences[e.b] in (2,3), f'Unconnected link {e.way}')
    for node, legs in directions.items():
        if len(legs) != 2:
            continue
        (ax, az), (bx, bz) = legs
        turn = math.atan2(abs(ax * bz - az * bx), -ax * bx - az * bz)
        check(turn <= math.radians(20), f'Angular street bend at {node}')
    check({n for n, count in occurrences.items() if count == 1} == {PORTAL}, 'Unexpected dead end')
    check(nodes.get(PORTAL) == (0, 0, 0), 'Missing origin')
    approach = [e for e in edges if e.way == APPROACH]
    check(occurrences[PORTAL] == 1 and all(not e.one_way for e in approach)
          and JOIN in round_trip(approach), 'Invalid km 46 link')
    synthetic = [count for node, count in occurrences.items() if node < 0]
    seams = len(synthetic) - manifest['sampleCount']
    check(all(count == 2 for count in synthetic) and len(edges) == expected + len(synthetic), 'Incomplete road coverage')
    check(round_trip(edges) == set(nodes), 'Unreachable or trapped nodes')
    for name, node in DISTRICTS.items():
        check(node in nodes, f'Disconnected district {name}')
    check({'Rio Capivari', 'Praça Monteiro Lobato', 'Bosque do Silêncio'} <= {f['name'] for f in manifest['features']}, 'Missing landmarks')
    print(f'{length/1000:.2f} km, {len(nodes)} round-trip nodes, {seams} road seams, {len(manifest["features"])} features')


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[3] / 'public/assets/places/campos-town/v1'
    pack = json.loads((root / 'manifest.json').read_bytes())
    parts = {(t['i'], t['j']): json.loads((root / f"t_{t['i']}_{t['j']}.json").read_bytes()) for t in pack['tiles']}
    verify(pack, parts, pack['edgeCount'])
