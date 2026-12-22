// node why-open.cjs x z r : tunnel spans near a point, whether they are open and deep, and what covers them.
const fs = require('node:fs'), path = require('node:path');
const { buildSync } = require('esbuild');
const outfile = path.join(__dirname, 'out', 'town-why.cjs');
buildSync({ stdin: { contents: `export * from './src/app/services/places/campos-town/town-pack';
  export * from './src/app/services/places/sao-paulo/tunnel-cuttings';`, resolveDir: path.resolve(__dirname, '../../..') },
  bundle: true, platform: 'node', outfile, logLevel: 'error', loader: { '.glsl': 'text' } });
const { joinLevels, TownPack, TOWN_WIDTHS, openCuttings, sunken } = require(outfile);
const root = path.resolve(__dirname, '../../../public/assets/places/sao-paulo/v1');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const tiles = manifest.tiles.map(({ i, j }) => JSON.parse(fs.readFileSync(path.join(root, `t_${i}_${j}.json`))));
const levels = [...new Set(Object.values(manifest.roads).map(r => r.level ?? 0))].filter(l => l < 0);
const layers = levels.map(level => new TownPack(manifest, tiles.map(t => ({ ...t })), TOWN_WIDTHS, level));
const ground = new TownPack(manifest, tiles);
joinLevels([ground, ...layers]);
const [x, z, r] = process.argv.slice(2).map(Number);
const i = Math.round(x / 480), j = Math.round(z / 360);
const floor = (u, w) => ground.height(ground.tile(Math.round(u / 480), Math.round(w / 360)) ?? ground.tile(i, j), u, w);
const near = new Set(openCuttings(ground, layers, i, j));
const f = n => n.toFixed(1);
for (const l of layers) for (const s of [...l.spans(l.tile(i, j), 40)]) {
  if (Math.hypot(s.x + s.dx / 2 - x, s.z + s.dz / 2 - z) > r) continue;
  const len = Math.hypot(s.dx, s.dz), nx = s.dz / len, nz = -s.dx / len, under = [];
  for (const t of [0, .5, 1]) for (const side of [-1, 0, 1]) {
    const q = side * (s.radius + (s.endRadius - s.radius) * t), u = s.x + s.dx * t + nx * q, w = s.z + s.dz * t + nz * q;
    const c = ground.clearance(u, w, 1, false, 'lower');
    if (c < 0) under.push(`${t}/${side}:${f(c)}`);
  }
  const d = t => f(floor(s.x + t * s.dx, s.z + t * s.dz) - s.y - t * s.dy);
  const e = t => [-1, 1].map(k => { const q = k * (s.radius + 2.5); return f(floor(s.x + t * s.dx + nx * q, s.z + t * s.dz + nz * q) - s.y - t * s.dy); }).join('|');
  console.log(`lv${l.level} ${(s.road.name ?? '-').slice(0, 22).padEnd(22)} ${f(s.x)},${f(s.z)} -> ${f(s.x + s.dx)},${f(s.z + s.dz)} y ${f(s.y)}..${f(s.y + s.dy)} ${near.has(s) ? 'OPEN ' : 'cover'} ${sunken(s, floor) ? 'deep' : 'shal'} depth ${d(0)}..${d(1)} sides ${e(0)} .. ${e(1)} ${under.length ? 'under street ' + under.join(' ') : ''}`);
}
