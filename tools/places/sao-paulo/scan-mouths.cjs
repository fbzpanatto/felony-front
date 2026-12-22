// Open and covered runs along each tunnel layer: short ones show as criss-crossing headwalls.
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const outfile = path.join(__dirname, 'out', 'town-mouths.cjs');
buildSync({ stdin: { contents: `export * from './src/app/services/places/campos-town/town-pack';
    export * from './src/app/services/places/sao-paulo/tunnel-cuttings';`, resolveDir: path.resolve(__dirname, '../../..') },
  bundle: true, platform: 'node', outfile, logLevel: 'error', loader: { '.glsl': 'text' } });
const { joinLevels, TownPack, TOWN_WIDTHS, openCuttings } = require(outfile);
const root = path.resolve(__dirname, '../../../public/assets/places/sao-paulo/v1');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const tiles = manifest.tiles.map(({ i, j }) => JSON.parse(fs.readFileSync(path.join(root, `t_${i}_${j}.json`))));
const layers = [-1, -2].map(level => new TownPack(manifest, tiles.map(t => ({ ...t })), TOWN_WIDTHS, level));
const ground = new TownPack(manifest, tiles);
joinLevels([ground, ...layers]);
const spans = [], open = new Set(), key = s => `${s.a}:${s.b}:${s.road.level}`;
for (const { i, j } of manifest.tiles) {
  for (const l of layers) for (const s of l.spans(l.tile(i, j))) spans.push(s);
  for (const s of openCuttings(ground, layers, i, j, 0)) open.add(key(s));
}
const at = new Map();
for (const s of spans) for (const n of [s.a, s.b]) at.set(n, [...(at.get(n) ?? []), s]);
const len = s => Math.hypot(s.dx, s.dz), seen = new Set(), runs = [];
for (const s of spans) {
  if (seen.has(s)) continue;
  const state = open.has(key(s)), run = [s]; seen.add(s);
  let flips = 0;
  for (const end of ['a', 'b']) {
    let n = s[end], last = s;
    for (;;) {
      const next = (at.get(n) ?? []).filter(o => o !== last);
      if (next.length !== 1) break;
      if (open.has(key(next[0])) !== state) { flips++; break; }
      if (seen.has(next[0])) break;
      last = next[0]; seen.add(last); run.push(last); n = last.a === n ? last.b : last.a;
    }
  }
  runs.push({ state, flips, metres: run.reduce((m, r) => m + len(r), 0), s });
}
const lim = Number(process.argv[2] ?? 40), short = runs.filter(r => r.flips === 2 && r.metres < lim);
console.log(`${runs.length} runs, mouths ${runs.reduce((m, r) => m + r.flips, 0) / 2}; under ${lim} m between two mouths: ${short.filter(r => r.state).length} open, ${short.filter(r => !r.state).length} covered`);
for (const r of short.slice(0, Number(process.argv[3] ?? 0))) {
  const y = ground.naturalHeight(ground.tile(Math.round(r.s.x / 480), Math.round(r.s.z / 360)), r.s.x, r.s.z);
  console.log(`${r.state ? 'open   ' : 'covered'} ${r.metres.toFixed(0).padStart(3)} m at ${r.s.x.toFixed(0)},${r.s.z.toFixed(0)} depth ${(y - r.s.y).toFixed(1)} lv${r.s.road.level} ${r.s.road.name ?? '-'}`);
}
