const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const out = path.join(__dirname, 'out');
fs.mkdirSync(out, { recursive: true });
const outfile = path.join(out, 'pack.cjs');
buildSync({ entryPoints: [path.join(__dirname, '../../../src/app/services/places/campos-town/town-pack.ts')], bundle: true, platform: 'node', outfile });
const { TownPack, TOWN_WIDTHS } = require(outfile);
const lane = TOWN_WIDTHS.avenueLane;
const edge = TOWN_WIDTHS.avenueEdge;
const four = 2*lane + edge, two = lane + edge, single = lane*.75 + edge;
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
    assert.equal(s.laneWidth, lane);
    const required = s.road.lanes * lane / 2 + edge;
    assert(Math.min(s.radius,s.endRadius) >= required - 1e-6, 'Narrow carriageway at ' + [s.x,s.z]);
    if (!s.road.oneWay) {
      assert(s.road.lanes >= 2);
      assert(Math.min(s.radius, s.endRadius) >= 6.24);
    }
    if (s.road.lanes === 4) {
      assert(!s.road.oneWay);
      assert.equal(s.radius, four);
      assert.equal(s.endRadius, s.radius);
    }
    if (s.corridor) {
      if (!avenues.has(s.corridor)) avenues.set(s.corridor, new Set());
      avenues.get(s.corridor).add(s);
    }
    // Check the ordinary cross section regardless of tile order or flared junctions.
    const width = 2 * Math.min(s.radius, s.endRadius);
    if (s.road.name && width < (widths.get(s.road.name)?.[1] ?? Infinity)) {
      widths.set(s.road.name, [s.laneWidth, width]);
    }
  }
}
assert.deepEqual(widths.get('Rua Condelac Chaves de Andrade'), [5.94, 12.48]);
assert.deepEqual(widths.get('Avenida Alto da Boa Vista'), [5.94, 12.48]);
assert.deepEqual(widths.get('Avenida Vitor Godinho'), [5.94, 12.48]);
const endpoints = new Map([
  [266394049, [6.24, 6.24]], [229002381, [6.24, 6.24]],
  [268467815, [four, two]], [258848031, [single, two]], [268467817, [two, single]],
]);
assert.deepEqual(new Set(avenues.keys()), new Set(endpoints.keys()));
for (const [name, spans] of avenues) {
  const ordered = [...spans].sort((a, b) => a.station - b.station);
  assert.equal(ordered[0].radius, endpoints.get(name)[0]);
  assert.equal(ordered.at(-1).endRadius, endpoints.get(name)[1]);
  const fork = 2734819278;
  if (name === 258848031) assert.equal(ordered.at(-1).b, fork);
  if (name === 268467817 || name === 268467815) assert.equal(ordered[0].a, fork);
  if (name === 268467815) assert(Math.hypot(ordered.at(-1).x + ordered.at(-1).dx - 3979.72, ordered.at(-1).z + ordered.at(-1).dz + 3461.26) < 1);
  let length = 0, lastJunction = -Infinity;
  for (const [index, span] of ordered.entries()) {
    if (name === 268467815) {
      assert(!span.road.oneWay);
      if (span.station < 4700) assert.equal(span.road.lanes, 4);
      if (pack.degree.get(span.a) > 2) {
        assert(span.station - lastJunction >= 30, 'Staggered junction at ' + span.a);
        lastJunction = span.station;
      }
    }
    if (name === 268467817 || name === 258848031) {
      assert(span.road.oneWay);
      if (span.station > 60 && span.station < 560) assert.equal(span.road.lanes, 2);
    }
    if (index) {
      const prev = ordered[index - 1];
      assert.equal(span.a, prev.b);
      assert.equal(span.radius, prev.endRadius);
      assert(Math.abs(span.station - prev.station - Math.hypot(prev.dx, prev.dz)) < 1);
    }
    if (span.road.lanes === (span.road.oneWay ? 2 : 4)) length += Math.hypot(span.dx, span.dz);
  }
  assert(length > (name === 268467815 ? 4500 : 200));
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
require('./check-touge.cjs')(pack, tiles);
