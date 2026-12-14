const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const out = path.join(__dirname, 'out');
fs.mkdirSync(out, { recursive: true });
const outfile = path.join(out, 'pack.cjs');
buildSync({ entryPoints: [path.join(__dirname, '../../../src/app/services/places/campos-town/town-pack.ts')], bundle: true, platform: 'node', outfile });
const { TownPack } = require(outfile);
const root = path.resolve(__dirname, '../../../public/assets/places/campos-town/v1');
const manifest = require(path.join(root, 'manifest.json'));
const tiles = manifest.tiles.map(({ i, j }) => require(path.join(root, `t_${i}_${j}.json`)));
const pack = new TownPack(manifest, tiles);
assert.throws(() => new TownPack(manifest, tiles.slice(1)), /Incomplete/);
assert.equal(pack.degree.get(0), 1);
const widths = new Map();
const avenues = new Map();

for (const tile of tiles) {
  for (const s of pack.spans(tile)) {
    if (!s.road.oneWay) {
      assert(s.road.lanes >= 2);
      assert(Math.min(s.radius, s.endRadius) >= 6.24);
    }
    if (s.road.lanes === 4) {
      assert(!s.road.oneWay);
      assert.equal(s.radius, 9.3);
      assert.equal(s.endRadius, s.radius);
      assert.equal(s.laneWidth, 4.5);
    }
    if (s.station > 0 || s.road.lanes === 4) {
      if (!avenues.has(s.road.name)) avenues.set(s.road.name, new Set());
      avenues.get(s.road.name).add(s);
    }
    if (s.road.name) widths.set(s.road.name, [s.laneWidth, s.radius * 2]);
  }
}
assert.deepEqual(widths.get('Rua Condelac Chaves de Andrade'), [5.94, 12.48]);
assert.deepEqual(widths.get('Avenida Alto da Boa Vista'), [5.94, 12.48]);
assert.deepEqual(widths.get('Avenida Vitor Godinho'), [5.94, 12.48]);
assert.deepEqual([...avenues.keys()].sort(), ['Avenida Adhemar de Barros', 'Avenida José de Oliveira Damas']);
for (const [name, spans] of avenues) {
  const ordered = [...spans].sort((a, b) => a.station - b.station);
  assert.equal(ordered[0].radius, 6.24);
  assert.equal(ordered.at(-1).endRadius, 6.24);
  let length = 0;
  for (const [index, span] of ordered.entries()) {
    if (index) {
      const prev = ordered[index - 1];
      assert.equal(span.a, prev.b);
      assert.equal(span.radius, prev.endRadius);
      assert(Math.abs(span.station - prev.station - Math.hypot(prev.dx, prev.dz)) < 1e-6);
    }
    if (span.road.lanes === 4) length += Math.hypot(span.dx, span.dz);
  }
  assert(length > 200);
  console.log(name, Math.round(length), 'm');
}
let samples = 0, worst = 0;
for (const tile of tiles) {
  const spans = pack.spans(tile);
  for (const [di, dj] of [[1, 0], [0, 1]]) {
    const neighbor = pack.tile(tile.i + di, tile.j + dj);
    if (!neighbor) continue;
    const other = pack.spans(neighbor);
    for (const s of spans) {
      const gap = di ? neighbor.minX - Math.max(s.x, s.x + s.dx) : neighbor.minZ - Math.max(s.z, s.z + s.dz);
      if (gap >= 0 && gap < Math.max(s.radius, s.endRadius) + 3 && s.x >= tile.minX && s.z >= tile.minZ && s.x <= tile.minX + 480 && s.z <= tile.minZ + 360) {
        assert(other.has(s), 'Missing road across seam');
      }
    }
    for (let d = 0; d <= (di ? 360 : 480); d += 2.5) {
      const x = neighbor.minX + dj * d, z = neighbor.minZ + di * d;
      const y = pack.height(tile, x, z);
      assert(Number.isFinite(y) && Math.abs(y - pack.height(neighbor, x, z)) < 1e-6);
      samples++;
    }
  }
  for (const [, , , x, y, z] of tile.roads) {
    const delta = Math.abs(pack.height(tile, x / 100, z / 100) - y / 100);
    worst = Math.max(worst, delta);
  }
}
console.log({ samples, worst });
assert(worst < 0.1);
require('./check-grade.cjs')(pack, tiles);
