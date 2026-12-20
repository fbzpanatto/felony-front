"""Bridge decks that dip and rise again (waves) and tunnels that bump: one line per chain with a swing over LIMIT m."""
import json
import sys
from collections import defaultdict
from pathlib import Path

root = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parents[3] / 'public/assets/places/sao-paulo/v1')
LIMIT = float(sys.argv[2]) if len(sys.argv) > 2 else .5
manifest = json.loads((root / 'manifest.json').read_text())
nxt, prev = {}, {}
for t in manifest['tiles']:
    for w, a, b, x, y, z, u, v, ww in json.loads((root / f"t_{t['i']}_{t['j']}.json").read_text())['roads']:
        level = manifest['roads'][str(w)].get('level', 0)
        # OSM bridge and tunnel ways only; promoted ramps (synthetic ids) legitimately run from deck to ground.
        if level and w < 10 ** 12:
            nxt[a] = (b, level, y / 100, v / 100, x / 100, z / 100, manifest['roads'][str(w)].get('name'))
            prev[b] = a
waves = []
for head in [n for n in nxt if n not in prev]:
    ys, n, seen = [], head, set()
    while n in nxt and n not in seen:
        seen.add(n)
        b, level, y, v, x, z, name = nxt[n]
        ys.append(y)
        n = b
    ys.append(v)
    sign = 1 if level > 0 else -1
    # Depth of the worst dip (bridge) or bump (tunnel) between higher (lower) points on both sides.
    worst = 0.
    for k in range(1, len(ys) - 1):
        left, right = max(ys[:k]) if sign > 0 else min(ys[:k]), max(ys[k + 1:]) if sign > 0 else min(ys[k + 1:])
        depth = (min(left, right) - ys[k]) * sign
        worst = max(worst, depth)
    if worst > LIMIT:
        waves.append((round(worst, 1), level, name or '', round(x), round(z)))
waves.sort(reverse=True)
print(f'{len(waves)} chains with a dip or bump over {LIMIT} m')
for w in waves[:12]:
    print(w)
