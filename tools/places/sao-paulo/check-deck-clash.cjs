// Pavement of two different levels that overlaps in plan with less than a deck's clearance between them.
const fs = require('node:fs');
const path = require('node:path');
const { TownPack, TOWN_WIDTHS } = require('./out/town-plot.cjs');
const root = path.resolve(__dirname, '../../../public/assets/places/sao-paulo/v1');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const tiles = manifest.tiles.map(({ i, j }) => JSON.parse(fs.readFileSync(path.join(root, `t_${i}_${j}.json`))));
const CLEAR = Number(process.env.CLEAR ?? 4.5);
const packs = [-2, -1, 0, 1, 2].map(level => new TownPack(manifest, tiles.map(t => ({ ...t })), TOWN_WIDTHS, level));
const ends = new Map();
for (const p of packs) for (const { i, j } of manifest.tiles) for (const s of p.spans(p.tile(i, j))) for (const [n, x, z] of [[s.a, s.x, s.z], [s.b, s.x + s.dx, s.z + s.dz]]) {
  const e = ends.get(n) ?? { x, z, levels: new Set() };
  e.levels.add(p.level);
  ends.set(n, e);
}
const seams = [...ends.values()].filter(e => e.levels.size > 1);
const cell = new Map();
for (const e of seams) { const k = `${Math.floor(e.x / 50)},${Math.floor(e.z / 50)}`; cell.set(k, [...(cell.get(k) ?? []), e]); }
const nearSeam = (x, z, r) => {
  for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const e of cell.get(`${Math.floor(x / 50) + u},${Math.floor(z / 50) + v}`) ?? []) if (Math.hypot(e.x - x, e.z - z) < r) return true;
  return false;
};
const clashes = new Map();
for (const { i, j } of manifest.tiles) {
  const spans = packs.map(p => [...p.spans(p.tile(i, j))]);
  for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) for (const s of spans[a]) for (const t of spans[b]) {
    for (let k = 0; k <= 4; k++) {
      const f = k / 4, x = s.x + s.dx * f, z = s.z + s.dz * f, y = s.y + s.dy * f;
      if (Math.floor(x / 480 + .5) !== i || Math.floor(z / 360 + .5) !== j) continue;
      const L = t.dx * t.dx + t.dz * t.dz, q = Math.max(0, Math.min(1, ((x - t.x) * t.dx + (z - t.z) * t.dz) / L));
      const d = Math.hypot(t.x + q * t.dx - x, t.z + q * t.dz - z), dy = Math.abs(t.y + q * t.dy - y);
      if (d >= s.radius + t.radius - 1 || dy >= CLEAR) continue;
      // Where a ramp meets its street the two levels share pavement by design.
      if (s.a === t.a || s.a === t.b || s.b === t.a || s.b === t.b || nearSeam(x, z, s.radius + t.radius + 12)) continue;
      const key = `${Math.round(x / 25)},${Math.round(z / 25)}`;
      if (!clashes.has(key)) clashes.set(key, { x: Math.round(x), z: Math.round(z), levels: [packs[a].level, packs[b].level], dy: +dy.toFixed(1), names: [s.road.name, t.road.name] });
    }
  }
}
const list = [...clashes.values()];
console.log(`${list.length} spots where two levels overlap with under ${CLEAR} m between them`);
for (const c of list.slice(0, Number(process.argv[2] ?? 20))) console.log(JSON.stringify(c));
fs.writeFileSync(path.join(__dirname, 'out', 'deck-clash.json'), JSON.stringify(list));
process.exitCode = list.length ? 1 : 0;
