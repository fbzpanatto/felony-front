const assert = require('node:assert/strict');
const path = require('node:path');
const { buildSync } = require('esbuild');
const root = path.resolve(__dirname, '../..');
const { outputFiles } = buildSync({
  stdin: { resolveDir: path.join(root, 'src/app/services'), contents: `
    import './challenges/mountain/campos-fixture';
    export { CONFIG } from '../models/constants';
    export { factorySpec } from './api/vehicle-spec';
    export { StreetTraffic } from './traffic/street/street-traffic';
    export { VehicleCollisions } from './game/vehicle-collisions';
    export { TrafficSensors } from './traffic/sensors';
    export { TrafficForecast } from './traffic/street/traffic-forecast';
    export { loadCorridor } from './places/taubate/corridor';
    export { buildCarriageway, assembleSp070, sp070ExitX } from './places/sp070/sp070-road';
    export { sp070LanesSteps } from './places/sp070/sp070-lanes';
    export { loadSaoPaulo, saoPauloTrafficSteps } from './places/sao-paulo/sao-paulo-world';
    export { SAO_PAULO_LANE_KEY } from './places/sao-paulo/sao-paulo-lanes';
    export { saoPauloPorts } from './places/sao-paulo/sao-paulo-portal';
    export { LaneAtlas } from './traffic/street/lane-atlas';
    export { townLanes, CAMPOS_LANE_KEY } from './places/campos-town/town-lanes';
    export { DEFAULT_STREET_SEED } from './city/world-seed';
    export { LANE_WIDTH } from './places/real-road/real-road';
    export { GHOST } from './traffic/street/lane-graph';
    export { TownPack } from './places/campos-town/town-pack';
    export { TownWorld } from './places/campos-town/town-world';
    export { TownDeck } from './places/campos-town/town-deck';
    export { TownBarriers } from './places/campos-town/town-walls';
    export { carry, townRoad } from './places/campos-town/town-road';
    export { townPavementMeshes } from './places/campos-town/town-pavement';
    export { pursuitSteps } from './places/campos-town/town-pursuit';
    export { StreetRouteField } from './police/street/street-route';
    export { driveTo } from './traffic/street/street-driver';
    export { steerReach, steerSoft } from '../models/steering-response';
    export { WorldHit, WALL_IMPACT_MIN } from './game/world-hit';
    export { nearestOnPaths } from './traffic/street/lane-graph';
    export { CAMPOS_HOME } from './places/campos-town/town-services';
    export { camposNavigation, pursuitNetwork } from './police/street/campos-navigation';
    export { StreetHeli } from './police/street/street-heli';
    export { BoxGeometry, MeshBasicMaterial, Texture } from 'three';
    export { StreetPolice } from './police/street/street-police';
    export { PoliceRecorder } from './police/street/police-recorder';
    export { StreetWallSight } from './police/street/street-wall-sight';
    export { StreetPit } from './police/street/street-pit';
    export { drain } from './city/street-pacer';
    export { mulberry32, checkOBBCollision } from '../models/utils';
    export { Vehicle } from '../models/vehicle';
    export { escalationFor } from '../models/escalation';
    export { WaveHeat } from './game/wave-heat';
    export { setPlaceRoad } from './game/place-support';
    export { updateVehicleSupport } from './game/vehicle-support';
    export { Group, Mesh, Scene } from 'three';
    export { CAMPOS_TOP, SAO_PAULO_ORIGIN } from '../models/world-descriptor';
    export { TrafficSpawner } from './traffic/spawn';
    export { VehiclePool } from './traffic/vehicle-pool';
    export { StreetSense } from './police/street/street-sense';
    export { onOtherLanes, openSeams, SeamBarriers } from './places/sao-paulo/level-seams';
    export { tunnelEdges, tunnelSite } from './places/sao-paulo/tunnel-edges';
    export { tunnelWalls } from './places/sao-paulo/tunnel-walls';
    export { TownGrade } from './places/campos-town/town-grade';
    export { CameraRig } from './graphics/camera-rig';
    export { BatchCuller } from './city/batch-cull';
    export { civilBudget } from './traffic/street/street-traffic';
    export { firstTrafficStation, populationSpacing, trafficAppearance } from './traffic/street/traffic-identity';
    export { trafficAvailable } from '../models/traffic-types';
    export { rushFactor } from '../models/daytime';
    export { lerp } from '../models/utils';
  ` },
  platform: 'node', bundle: true, format: 'cjs', write: false, tsconfig: path.join(root, 'tsconfig.app.json'),
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, require);
const api = mod.exports;
for (const type of Object.keys(api.CONFIG.VEHICLES)) {
  api.CONFIG.VEHICLES[type] = api.factorySpec(type, api.CONFIG.VEHICLES[type]);
}
if (process.argv.includes('--release')) {
  // Finish each route in the same tick regardless of build machine load.
  const build = api.StreetRouteField.prototype.build;
  api.StreetRouteField.prototype.build = function(target, station) {
    return build.call(this, target, station, Infinity);
  };
}
const assets = path.join(root, 'public/assets/places/campos-town/v1');
const manifest = require(path.join(assets, 'manifest.json'));
const tiles = manifest.tiles.map(({ i, j }) => require(path.join(assets, 't_' + i + '_' + j + '.json')));
const pack = new api.TownPack(manifest, tiles);
const world = new api.TownWorld(pack);
for (const tile of tiles) {
  const walls = new api.TownBarriers(), deck = new api.TownDeck();
  const road = api.drain(api.townRoad(pack, tile, walls, world.route.sections[1], world.grade));
  for (const i of road.spans) deck.add(road.sections[i], road.sections[i + 1]);
  world.decks.set(tile, deck);
  world.barriers.set(tile, walls);
}
api.setPlaceRoad(world);
const town = api.drain(api.pursuitSteps(world));
if (process.argv.includes('--world')) {
  require('./corridor.cjs')(api, town, world).catch(e => { console.error(e); process.exitCode = 1; });
  return;
}
const graph = api.camposNavigation(town);
const { paths } = graph;
assert.equal(api.camposNavigation(town), graph);
assert.equal(graph.junctions, town.traffic.junctions);
const mountain = town.traffic.paths.length;
assert(paths.some(p => p.id < mountain && p.succ.includes(mountain)));
assert(paths[mountain + 1].succ.some(id => id < mountain));
for (const p of paths) for (const id of p.succ) assert(paths[id]?.id === id);
const downhill = paths.find(p => p.id < mountain && p.succ.includes(mountain));
const uphill = paths.find(p => p.id >= mountain && p.succ.includes(mountain + 1));
const dt = 1 / 60;
function place(v, lane, s, speed, tangent = false) {
  let i = 0;
  while (i < lane.fx.length - 1 && lane.cum[i + 1] < s) i++;
  v.pos.set(lane.xs[i] + lane.fx[i] * (s - lane.cum[i]), lane.zs[i] + lane.fz[i] * (s - lane.cum[i]));
  let dx = lane.fx[i], dz = lane.fz[i];
  if (tangent) {
    const u = (s - lane.cum[i]) / (lane.cum[i+1] - lane.cum[i]);
    const angle = lane.angle[i] + u * (lane.angle[i+1] - lane.angle[i]);
    dx = Math.sin(angle);
    dz = Math.cos(angle);
  }
  v.angle = Math.atan2(dx, dz);
  v.speed = speed;
  v.vel.set(speed * dx, speed * dz);
  api.updateVehicleSupport(v);
  return i;
}
function setup(roll, playerType = 'sedan') {
  Math.random = api.mulberry32(0x5eed);
  const player = new api.Vehicle('player', playerType, 0);
  const graphics = { sparks() {}, explosion() {}, engineSmoke() {}, addShake() {} };
  const police = new api.StreetPolice({
    graph, cops: [], pool: [], classRoll: () => roll, scene: new api.Scene(),
    city: { isOnRoad: (x,z) => world.onRoad(x,z), collideBuildings: (p,r,n) => world.collide(p,r,n) ? n : null,
      wheelSurface: (x,z) => ({ y: world.groundY(x,z), grass: !world.onRoad(x,z), finish: 'asphalt' }),
      collideSignals: () => null, smashProps: () => 0 },
    graphics, audio: { explosion() {} }, pit: new api.StreetPit(graphics, () => 0),
    vehicleFactory: { createMesh(v) { v.mesh = new api.Group(); v.wheels.push(new api.Mesh()); v.frontWheelPivots.push(new api.Group()); } },
    hidden: () => false, esc: () => api.escalationFor(1),
  });
  const ctx = { player, heat: 3, time: 0, playerBaseTop: 38 };
  return { ctx, police, player };
}
function drive(lane, turn, exit, roll, speed = 20, distance = 55, traffic = false, recovery = false) {
  const { ctx, police, player } = setup(roll);
  const start = Math.max(2, lane.length - distance);
  const k = place(player, lane, start, 0);
  police.makeCop(player.pos.x, player.pos.y, lane, start, k, 3);
  police.spawnTimer = 100;
  const unit = police.list[0], c = unit.car;
  // Only recovery starts the cruiser with the original segment heading.
  place(c, lane, start, speed, !recovery);
  const goal = Math.min(35, exit.length - 3);
  const civilian = new api.Vehicle('traffic', 'sedan', 0);
  let blocked = false, clearAt = 0;
  ctx.forEachVehicleInto = (x, z, out) => {
    out.push(player);
    if (ctx.time < clearAt) out.push(civilian);
  };
  const field = police.navigation.field;
  let hits = 0, off = 0, conflict = 0, min = Infinity, brake = false, entered = false, impactMax = 0;
  const hit = police.driver.hitWorld;
  const resolve = hit.resolve.bind(hit);
  hit.resolve = (...args) => {
    const impact = resolve(...args);
    if (impact > 0) {
      hits++;
      if (recovery) {
        entered = false;
        min = Infinity;
      }
    }
    impactMax = Math.max(impactMax, impact);
    return impact;
  };
  for (let i = 0; i < (turn.length / 9 + 9) / dt; i++) {
    const s = i * dt * 9;
    if (s < turn.length) place(player, turn, s, 9);
    else place(player, exit, Math.min(goal,s-turn.length), s < turn.length + goal ? 9 : 0);
    if (traffic && unit.cornering && !clearAt) {
      place(civilian, lane, Math.min(lane.length, unit.s + 8), 0);
      clearAt = ctx.time + 0.35;
    }
    ctx.time += dt;
    police.update(dt, ctx);
    blocked ||= unit.cornering && police.driver.passing.scan.blocker === civilian;
    field.pump(Infinity);
    assert(Number.isFinite(c.pos.x+c.pos.y+c.speed));
    entered ||= unit.path === turn.id && (unit.onRail || unit.trackingRoad);
    if (unit.cornering && (unit.squeezing || unit.passing || unit.pitArmed || unit.boxing || police.driver.interception.unit)) conflict++;
    if (unit.path === lane.id && police.driver.controls.brake > 0) brake = true;
    if (!world.onRoad(c.pos.x,c.pos.y)) off++;
    if (s > turn.length) min = Math.min(min, c.pos.distanceTo(player.pos));
    if (min < 10) break;
  }
  return { lane:lane.id, turn:turn.id, exit:exit.id, type:c.type, speed, blocked, hits, impactMax, off, conflict, brake, entered, min };
}
const cases = [];
for (const lane of paths) {
  if (lane.kind !== 'lane' || lane.length < 55) continue;
  for (const id of lane.succ) {
    const turn = paths[id], exit = paths[turn.succ[0]];
    if (turn.kind !== 'connector' || exit.length < 45 || turn.turnRadius < 6) continue;
    const dot = lane.fx.at(-1)*exit.fx[0] + lane.fz.at(-1)*exit.fz[0];
    if (Math.abs(dot) > 0.45) continue;
    cases.push([lane,turn,exit]);
  }
}
function checkShortcuts() {
  const car = new api.Vehicle('police', 'interceptor', 0);
  const target = new api.Vehicle('player', 'sedan', 0);
  const city = { isOnRoad: (x, z) => world.onRoad(x, z) };
  const walls = new api.StreetWallSight(city);
  let rejected = 0, clear = 0;
  for (const [lane, , exit] of cases) {
    place(car, lane, lane.length - 24, 0);
    place(target, exit, 6, 0);
    const { x, y: z } = target.pos;
    if (!world.onRoad((car.pos.x + x) / 2, (car.pos.y + z) / 2)) continue;
    const steps = Math.ceil(car.pos.distanceTo(target.pos) / 2);
    const free = walls.roadClear(car, x, z, city, steps);
    if (free) clear++;
    else if (!walls.clearPath(car, x, z, car.spec.wid / 2, true, steps)) rejected++;
  }
  console.log('shortcuts', { rejected, clear });
  assert(rejected > 0 && clear > 0);
}
if (process.argv.includes('--hairpins')) {
  require('./hairpins.cjs')({ api, paths, setup, place, dt });
  return;
}
if (process.argv.includes('--handoff')) {
  require('./handoff.cjs')({ api, paths, setup, place, dt });
  return;
}
if (process.argv.includes('--yield')) {
  require('./yield.cjs')({ api, paths, setup, place, dt });
  return;
}
if (process.argv.includes("--replay")) {
  require("./replay.cjs")({ api, paths, place, setup, dt }, process.argv[process.argv.indexOf("--replay") + 1]);
  return;
}
if (process.argv.includes('--parallel')) {
  require('./contraflow.cjs')({ api, paths, setup, place, dt });
  require('./coverage.cjs')({ api, paths, setup, place, dt });
  require('./parallel.cjs')({ api, paths, setup, place, dt });
  return;
}
if (process.argv.includes('--convoy')) {
  require('./convoy.cjs')({ api, paths, cases, setup, place, dt });
  return;
}
if (process.argv.includes('--air')) {
  require('./air.cjs')({ api, paths, place, setup, dt });
  return;
}
if (process.argv.includes('--video')) {
  require('./video.cjs')({ api, cases, paths, place, setup, dt, world });
  return;
}
checkShortcuts();
const samples = [...cases.slice(0,12), ...cases.filter((_, i) => i > 12 && i % 32 === 0)];
const results = samples.map(args => drive(...args, 0));
for (const args of samples.slice(0,6)) {
  results.push(drive(...args, 0.6, 16), drive(...args, 0.999, 16));
}
const traffic = samples.slice(0, 6).map(args => drive(...args, 0, 16, 55, true));
const stress = samples.map(args => drive(...args, 0, 20, 42));
// Locate the Campos loop by its approach, since generated lane IDs can shift.
const loop = cases.find(([lane, turn, exit]) => lane === exit &&
  Math.hypot(turn.xs[0] - 2445.677, turn.zs[0] + 48030.005) < 1);
assert(loop, 'Missing Campos recovery approach near 2445.677, -48030.005');
if (!samples.includes(loop)) stress.push(drive(...loop, 0, 20, 42));
const recovery = [drive(...loop, 0, 20, 42, false, true)];
const portal = [downhill, uphill].map(lane => {
  const middle = paths[lane.id === downhill.id ? mountain : mountain + 1];
  const exit = paths[middle.succ[0]];
  return drive(lane, middle, exit, 0, 14);
});
const passed = r => r.entered && !r.off && !r.conflict && r.min <= 12;
// The police feel the gutter too: one brush too light to damage the car is not a collision.
const clean = r => r.hits <= 1 && r.impactMax <= api.WALL_IMPACT_MIN;
console.log({ tiles: tiles.length, junctions: graph.junctions.length });
for (const [name, runs] of Object.entries({ results, traffic, portal, stress, recovery })) {
  for (const r of runs) if (r.hits || !passed(r)) console.log(name, JSON.stringify(r));
  console.log(name, { runs: runs.length, braking: runs.filter(r => r.brake).length,
    reached: runs.filter(passed).length, impacts: runs.filter(r => r.hits).length,
    blocked: runs.filter(r => r.blocked).length });
}
assert(samples.length > 0);
assert(results.every(r => passed(r) && r.brake && clean(r)));
assert(traffic.some(r => r.blocked));
assert(traffic.every(r => passed(r) && clean(r)));
assert(portal.every(r => passed(r) && clean(r)));
assert(stress.every(r => passed(r) && r.brake && clean(r)));
assert(recovery.every(r => passed(r) && r.brake && r.hits <= 1 && r.impactMax <= 3));
