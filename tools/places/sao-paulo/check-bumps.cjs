// Rolls wheels down every lane at 1 m steps and lists the bumps, dips and steps a car would feel: node check-bumps.cjs [SHARD=k/n] [rows]
// Reads the lanes of the last check-server.cjs run. A bump is the height that leaves the line through the points 1 m before and after.
const fs = require('node:fs'), path = require('node:path');
const { deserialize } = require('node:v8');
const { shard, world, W, D } = require('./client-city.cjs');
const BUMP = Number(process.env.BUMP ?? .12), out = path.join(__dirname, 'out'), O = { x: -W, z: -3 * D };
const { graph: { paths } } = deserialize(fs.readFileSync(path.join(out, 'server-lanes.bin')));
const byTile = new Map();
for (const p of paths) for (let s = 0; s < p.length; s++) {
  let k = 0;
  while (k + 1 < p.cum.length - 1 && p.cum[k + 1] < s) k++;
  const f = (s - p.cum[k]) / (p.cum[k + 1] - p.cum[k] || 1), at = a => a[k] + (a[k + 1] - a[k]) * f;
  const x = at(p.xs) - O.x, z = at(p.zs) - O.z, tile = Math.round(x / W) + ',' + Math.round(z / D);
  if (!byTile.has(tile)) byTile.set(tile, []);
  byTile.get(tile).push(x, z, at(p.ys), p.fx[k], p.fz[k], p.id);
}
const rows = [];
let probes = 0;
for (const [i, j] of shard()) {
  const list = byTile.get(i + ',' + j) ?? [];
  for (let n = 0; n < list.length; n += 6) {
    const [x, z, y, fx, fz, id] = list.slice(n, n + 6);
    for (const side of [-1.1, 0, 1.1]) {
      // Past the kerb the ground may drop: a wall or the kerb keeps the car from it.
      const at = d => { world.atHeight(y); return world.deckHeight(x + fx * d + fz * side, z + fz * d - fx * side, 0); };
      const a = at(-1), b = at(0), c = at(1);
      probes++;
      if (!Number.isFinite(a + b + c)) continue;
      const bump = b - (a + c) / 2;
      if (Math.abs(bump) > BUMP) rows.push({ x: +x.toFixed(1), z: +z.toFixed(1), bump: +bump.toFixed(2), y: +y.toFixed(2), wheel: +b.toFixed(2), side, id, kind: paths[id].kind });
    }
  }
}
const spots = [];
for (const row of rows.sort((a, b) => Math.abs(b.bump) - Math.abs(a.bump))) {
  const near = spots.find(s => Math.hypot(s.x - row.x, s.z - row.z) < 15 && Math.abs(s.y - row.y) < 3);
  if (near) near.count++;
  else spots.push({ ...row, count: 1 });
}
const [part] = (process.env.SHARD ?? '0/1').split('/');
fs.writeFileSync(path.join(out, `bumps-${part}.json`), JSON.stringify(spots));
console.log(JSON.stringify({ probes, bumps: rows.length, spots: spots.length }));
for (const s of spots.slice(0, Number(process.argv[2] ?? 10))) console.log(JSON.stringify(s));
process.exitCode = spots.length ? 1 : 0;
