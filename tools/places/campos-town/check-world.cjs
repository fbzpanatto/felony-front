const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const out = path.join(__dirname, 'out');
fs.mkdirSync(out, { recursive: true });
const outfile = path.join(out, 'town-world.cjs');
buildSync({
  stdin: {
    contents: `
      import './src/app/services/challenges/mountain/campos-fixture';
      export * from './src/app/services/places/campos-town/town-world';
      export * from './src/app/services/places/campos-town/town-pursuit';
      export { nearestOnPaths } from './src/app/services/traffic/street/lane-graph';
      export * from './src/app/services/places/campos-town/town-ground';
      export * from './src/app/services/places/campos-town/town-water-mesh';
      export * from './src/app/services/places/campos-town/town-houses';
      export * from './src/app/services/places/campos-town/town-access';
      export * from './src/app/services/places/campos-town/town-lots';
      export * from './src/app/services/places/campos-town/town-forecourts';
      export * from './src/app/services/places/campos-town/furniture-plan';
      export * from './src/app/services/graphics/chunk-view-cull';
      export { STATIC_SHADOW } from './src/app/services/graphics/shadow-cache';
      export { drain } from './src/app/services/city/street-pacer';
      export * as THREE from 'three';
      export * from './src/app/services/places/real-road/road-mesh';
      export * from './src/app/services/places/campos-town/town-walls';
      export * from './src/app/services/places/campos-town/town-road';
      export * from './src/app/services/places/campos-town/town-pavement';
      export { Vehicle } from './src/app/models/vehicle';
      export * from './src/app/services/places/campos-town/town-deck';
      export * from './src/app/services/places/campos-town/town-services';
      export * from './src/app/services/places/campos-town/town-fork';
      export * from './src/app/services/places/campos-town/town-pack';
      export * from './src/app/models/world-descriptor';
      export { CONFIG, BUS_WHEELBASE_RATIO } from './src/app/models/constants';
    `,
    resolveDir: path.resolve(__dirname, '../../..'),
  },
  bundle: true, platform: 'node', outfile,
});
const { TownWorld, TownPack, TownBarriers, townRoad, TownDeck, forkMarkings, CAMPOS_TOP: top, tileKind } = require(outfile);
const { Vector2 } = require('three');
const root = path.resolve(__dirname, '../../../public/assets/places/campos-town/v1');
const manifest = require(path.join(root, 'manifest.json'));
const tiles = manifest.tiles.map(({ i, j }) => require(path.join(root, `t_${i}_${j}.json`)));
const pack = new TownPack(manifest, tiles);
if (process.argv.includes('--scan-streets')) {
  require('./scan-streets.cjs')(new TownWorld(pack), tiles, require(outfile));
  return;
}
require('./check-corners.cjs')(require(outfile), pack);
assert.deepEqual([...pack.degree].filter(([, degree]) => degree === 1), [[0,1]]);
assert.equal(pack.degree.get(2734763785),2,'Araponga must continue past the former turnaround');
assert.equal(pack.degree.get(12992601091),3,'Missing Araponga side street');
assert.equal(pack.degree.get(3875784639),3,'Missing connection to Rua Canário');
const world = new TownWorld(pack);
require('./check-junction-grade.cjs')(world,require(outfile));
require('./check-pursuit.cjs')(world,require(outfile));
assert.equal(world.covers(0, 0), false);
assert.equal(world.groundY(0, 0), null);
for (const t of tiles) assert.equal(tileKind(t.i + top.x/480, t.j + top.z/360), 'open');
const normal = new Vector2();
for (const section of world.route.sections.slice(1, -1)) {
  if (section.meters <= 1000) {
    assert.equal(section.layout.lanes, 2, 'Summit lanes at ' + section.meters);
    assert.equal(section.layout.travelLanes, 1);
    assert.equal(section.divider, 0, 'Summit centre line at ' + section.meters);
    assert.equal(section.radius, world.route.layout[0].radius, 'Summit width at ' + section.meters);
  }
  const { x, y, z } = section.p;
  const ground = world.groundY(top.x + x, top.z + z);
  assert(ground !== null && Math.abs(ground - top.y - y) < .01, 'Mountain centre height at ' + section.meters);
  for (const sign of [-1, 1]) {
    const offset = sign * (section.radius - 3);
    const pos = new Vector2(top.x + x + section.tz * offset, top.z + z - section.tx * offset);
    assert(world.onRoad(pos.x, pos.y), 'Mountain coverage at ' + section.meters);
    assert(!world.collide(pos, 1.2, normal), 'Unexpected guardrail at ' + section.meters);
  }
}
const tile = pack.tile(0,0);
const barriers = new TownBarriers();
const steps = townRoad(pack, tile, barriers, world.route.sections[1]);
let result = steps.next();
while (!result.done) result = steps.next();
const streets = result.value;
const islandEdges = streets.sections.filter(s =>
  s.radius < 3 && Math.abs(s.p.x) < 20 && s.p.z < -100 && s.p.z > -153);
assert(islandEdges.length > 0);
for (const s of islandEdges) {
  const x = s.p.x - s.radius * s.tz, z = s.p.z + s.radius * s.tx;
  assert(pack.clearance(x,z) < .2, 'Exposed terrain inside roundabout edge at ' + [x,z]);
}
const markings = forkMarkings(streets.forks);
assert(markings && markings.geometry.attributes.position.array.every(Number.isFinite));
const deck = new TownDeck();
for (const i of streets.spans) deck.add(streets.sections[i], streets.sections[i+1]);
require(outfile).drain(require(outfile).townPavementMeshes(streets, deck));
world.decks.set(tile, deck);
world.barriers.set(tile,barriers);
for (const side of [-1,1]) {
  let previous;
  for (let d = -35; d <= 45; d += .25) {
    const z = d * side, x = -z * .0135 + 2.97 * side;
    const pos = new Vector2(top.x+x,top.z+z);
    assert(world.onRoad(pos.x,pos.y));
    assert(!world.collide(pos,1.2,normal), 'Blocked summit at ' + z);
    const y = world.groundY(pos.x,pos.y);
    assert(Number.isFinite(y));
    if (previous !== undefined) assert(Math.abs(previous-y)<.1, 'Portal height jump at ' + z);
    previous = y;
  }
}
const fork = [...pack.spans(tile)];
for (const [id, side] of [[229002366, 1], [258848034, -1]]) {
  const leg = fork.filter(s => s.road === manifest.roads[id]);
  let previous;
  for (let d = 51.63; d < 109; d += .25) {
    const span = leg.find(s => (d + s.z) * (d + s.z + s.dz) <= 1e-6);
    assert(span, 'Missing entrance lane at ' + d);
    const x = span.x - (d + span.z) * span.dx / span.dz;
    const y = world.groundY(top.x + x, top.z - d);
    assert(Number.isFinite(y));
    if (previous !== undefined) assert(Math.abs(previous - y) < .1, 'Entrance height jump at ' + d);
    previous = y;
    if (d === 51.63) assert(Math.abs(x - .7 - side * 3.12) < .01);
    for (const offset of [-2.9, 0, 2.9]) {
      assert(world.onRoad(top.x + x + offset, top.z - d), 'Narrow lane at ' + d);
      const pos = new Vector2(top.x + x + offset / 2, top.z - d);
      assert(!world.collide(pos, 1.2, normal), 'Blocked entrance lane at ' + d);
    }
  }
}
for (let z = 2; z <= 130; z += 2) {
  const s = world.route.sections.find(section => section.p.z >= z);
  assert.equal(barriers.push(s.p.x + s.radius + 3, z, 1, normal), 0, 'Duplicate wall beside mountain rail');
}
for (const z of [-30,30]) {
  const pos = new Vector2(top.x,top.z+z);
  while (pos.x < top.x+15 && !world.collide(pos,1,normal)) pos.x += .1;
  assert(pos.x < top.x+10 && normal.x < -.5, 'Missing roadside barrier');
}
for (const [x,z] of [[2.56,30],[4061,-3626],[669,-1234]]) {
  const v = { pos: new Vector2(top.x+x,top.z+z), angle: 0, wheelbase: 3 };
  world.support(v);
  assert(Number.isFinite(v.roadY) && Math.abs(v.roadGrade) < .15);
  assert(world.onRoad(v.pos.x,v.pos.y));
}
console.log('Campos world: terrain, endpoint, two-way summit, rails, walls and dev locations OK');
require('./check-rails.cjs')(world, tiles, require(outfile));
require('./check-heavy.cjs')(world, require(outfile));
require('./check-ground.cjs')(world, tiles, require(outfile).townGround, require(outfile).roadTerrain);
require('./check-bed.cjs')(world, tiles, require(outfile));
