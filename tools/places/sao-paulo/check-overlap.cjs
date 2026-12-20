const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const out = path.join(__dirname, 'out', 'town-overlap.cjs');
buildSync({
  stdin: { contents: `export * from './src/app/services/places/campos-town/town-pack';`, resolveDir: path.resolve(__dirname, '../../..') },
  bundle: true, platform: 'node', outfile: out, logLevel: 'error', loader: { '.glsl': 'text' },
});
const { TownPack } = require(out);
const root = path.resolve(__dirname, '../../../public/assets/places/sao-paulo/v1');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const tiles = manifest.tiles.map(({ i, j }) => JSON.parse(fs.readFileSync(path.join(root, `t_${i}_${j}.json`))));
const pack = new TownPack(manifest, tiles);
const byName = new Map();
let total = 0;
const seen = new Set();
for (const { i, j } of manifest.tiles) {
  const tile = pack.tile(i, j);
  const spans = pack.spans(tile, 40);
  for (const s of pack.spans(tile)) {
    if (!s.road.oneWay) continue;
    const len = Math.hypot(s.dx, s.dz), mx = s.x + s.dx / 2, mz = s.z + s.dz / 2;
    const id = `${Math.round(mx * 10)},${Math.round(mz * 10)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const o of spans) {
      if (o === s || !o.road.oneWay || o.road === s.road) continue;
      const ol = Math.hypot(o.dx, o.dz);
      if ((s.dx * o.dx + s.dz * o.dz) / (len * ol) > -.9) continue;
      const t = Math.max(0, Math.min(1, ((mx - o.x) * o.dx + (mz - o.z) * o.dz) / (ol * ol)));
      const gap = Math.hypot(o.x + t * o.dx - mx, o.z + t * o.dz - mz);
      if (t <= 0 || t >= 1 || gap >= (s.radius + s.endRadius) / 2 + (o.radius + o.endRadius) / 2) continue;
      total += len;
      const name = s.road.name ?? `way ${s.way ?? '?'}`;
      const item = byName.get(name) ?? { km: 0, gap: 0, n: 0, at: [Math.round(mx), Math.round(mz)], lanes: `${s.road.lanes}+${o.road.lanes}`, r: (s.radius + o.radius).toFixed(1) };
      item.km += len / 1000; item.gap += gap; item.n++;
      byName.set(name, item);
      break;
    }
  }
}
console.log(`${(total / 1000).toFixed(1)} km of one-way pavement overlapping an opposite carriageway`);
for (const [name, v] of [...byName].sort((a, b) => b[1].km - a[1].km).slice(0, 15))
  console.log(name, v.km.toFixed(2), 'km, mean gap', (v.gap / v.n).toFixed(1), 'm, radii sum', v.r, 'lanes', v.lanes, 'at', v.at.join(','));
