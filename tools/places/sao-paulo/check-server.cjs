// Runs traffic down every lane of the city and asks the street authority about it: node check-server.cjs [rows]
// Each car stands at the height the game gives its wheels, up to a metre off its lane centre. A refusal keeps the player out of that car.
// JOBS=n parts measure the wheels at the same time. REUSE=1 asks again with the lanes and wheels of the last run, after a change to the
// authority alone. Exits 1 on any refusal.
const fs = require('node:fs'), path = require('node:path');
const { spawn } = require('node:child_process');
const { deserialize, serialize } = require('node:v8');
const { buildSync } = require('esbuild');
const repo = path.resolve(__dirname, '../../..'), assets = path.join(repo, 'public'), out = path.join(__dirname, 'out');
const W = 480, D = 360, PARTS = 12, REACH = 300, STEP = 12, KEY = '-9:9';
const read = name => JSON.parse(fs.readFileSync(path.join(out, name))), write = (name, data) => fs.writeFileSync(path.join(out, name), JSON.stringify(data));

/** The height under both axles of the cars in this part's tiles, on the streets the game draws. */
function wheels(part) {
  const { shard, world } = require('./client-city.cjs');
  const cars = read('server-cars.json'), byTile = new Map(), heights = [];
  cars.forEach((car, n) => {
    const tile = Math.round(car.x / W) + ',' + Math.round(car.z / D);
    if (!byTile.has(tile)) byTile.set(tile, []);
    byTile.get(tile).push(n);
  });
  for (const [i, j] of shard()) for (const n of byTile.get(i + ',' + j) ?? []) {
    const { x, y, z, angle, half } = cars[n], fx = Math.sin(angle) * half, fz = Math.cos(angle) * half;
    world.atHeight(y);
    const front = world.groundY(x + fx, z + fz), rear = world.groundY(x - fx, z - fz);
    if (front !== null && rear !== null) heights.push([n, +((front + rear) / 2).toFixed(3)]);
  }
  write(`server-wheels-${part}.json`, heights);
}

function authority() {
  const { streetPack } = require('../../street-authority/street-manifest.cjs');
  globalThis.fetch = async url => {
    const file = path.join(assets, url), folder = path.relative(path.join(assets, 'assets/places'), path.dirname(file));
    return { ok: true, status: 200, json: async () => streetPack(folder, path.basename(file), JSON.parse(fs.readFileSync(file))) };
  };
  const [{ text }] = buildSync({
    stdin: { resolveDir: repo, contents: `
      export { makeWorld, urbanLanes, deckGround, DEFAULT_STREET_SEED } from './tools/street-authority/world';
      export { loadSaoPaulo, saoPauloTrafficSteps } from './src/app/services/places/sao-paulo/sao-paulo-world';
      export { runToEnd } from './src/app/services/places/sp070/sp070-road';
      export { firstTrafficStation, populationSpacing, trafficAppearance } from './src/app/services/traffic/street/traffic-identity';
      export { minimumRadius } from './src/app/services/places/campos-town/town-clearance';
      export { STREET_CONFIG } from './src/app/models/street-config';
      export { SAO_PAULO_ORIGIN } from './src/app/models/world-descriptor';
      export { GHOST } from './src/app/services/traffic/street/lane-graph';` },
    bundle: true, platform: 'node', write: false, logLevel: 'error',
    define: { COLLISION_BOUNDS: JSON.stringify({ seed: require('../../street-authority/collision-bounds.json').seed, tiles: {} }) },
  }).outputFiles;
  const found = { exports: {} };
  new Function('module', 'exports', 'require', text)(found, found.exports, require);
  return found.exports;
}

/** Three cars of every lane, each followed for REACH metres along its way. */
function traffic(g, { graph: { paths }, flags }) {
  const cars = [], O = g.SAO_PAULO_ORIGIN, seed = g.DEFAULT_STREET_SEED;
  let turn = 0;
  for (const lane of paths) {
    if (lane.kind !== 'lane' || flags[lane.id] & g.GHOST) continue;
    const spacing = g.populationSpacing(lane.rank), first = g.firstTrafficStation(seed, `${KEY}:${lane.id}`, lane.rank);
    const bins = Math.max(0, Math.ceil((lane.length - first) / spacing));
    for (const bin of new Set([0, bins >> 1, bins - 1])) {
      if (bin < 0 || bin >= bins) continue;
      const id = `${KEY}:${lane.id}:${bin}`, { type } = g.trafficAppearance(seed, id), radius = g.minimumRadius(type);
      if ((lane.turnRadius ?? Infinity) < radius) continue;
      const half = g.STREET_CONFIG.VEHICLES[type].len * g.STREET_CONFIG.WHEELBASE_RATIO / 2;
      let road = lane, s = first + bin * spacing, driven = 0;
      while (road && driven <= REACH) {
        if (s > road.length) {
          s -= road.length;
          const open = [...road.succ].map(n => paths[n]).filter(p => !(flags[p.id] & g.GHOST) && (p.turnRadius ?? Infinity) >= radius);
          road = open.length ? open[turn++ % open.length] : undefined;
          continue;
        }
        let k = 0;
        while (k + 1 < road.cum.length - 1 && road.cum[k + 1] < s) k++;
        const f = (s - road.cum[k]) / (road.cum[k + 1] - road.cum[k] || 1), at = a => a[k] + (a[k + 1] - a[k]) * f;
        const aside = turn++ % 3 - 1, fx = road.fx[k], fz = road.fz[k];
        cars.push({ id, type, half, x: at(road.xs) - O.x + fz * aside, z: at(road.zs) - O.z - fx * aside, y: at(road.ys), angle: Math.atan2(fx, fz), driven, road: road.id, kind: road.kind });
        s += STEP;
        driven += STEP;
      }
    }
  }
  return cars;
}

async function main() {
  fs.mkdirSync(out, { recursive: true });
  const g = authority(), O = g.SAO_PAULO_ORIGIN, city = await g.loadSaoPaulo();
  const stored = path.join(out, 'server-lanes.bin'), reuse = !!process.env.REUSE;
  const lanes = reuse ? deserialize(fs.readFileSync(stored)) : g.runToEnd(g.saoPauloTrafficSteps(city));
  if (!reuse) fs.writeFileSync(stored, serialize({ ...lanes, coverPaths: undefined }));
  g.urbanLanes.set(KEY.replace(':', ','), { lanes, ground: g.deckGround(city) });
  const cars = reuse ? read('server-cars.json') : traffic(g, lanes);
  if (!reuse) write('server-cars.json', cars);
  let next = reuse ? PARTS : 0;
  const work = async () => {
    while (next < PARTS) {
      const part = next++;
      const code = await new Promise(done => spawn(process.execPath, ['--max-old-space-size=2300', __filename, '--wheels', part],
        { stdio: 'inherit', env: { ...process.env, SHARD: `${part}/${PARTS}` } }).on('exit', done));
      if (code) throw new Error(`Part ${part} failed`);
    }
  };
  await Promise.all(Array.from({ length: Number(process.env.JOBS ?? 3) }, work));
  const { inspectTraffic } = g.makeWorld(g.DEFAULT_STREET_SEED), refused = {}, rows = [];
  let asked = 0;
  for (let part = 0; part < PARTS; part++) for (const [n, y] of read(`server-wheels-${part}.json`)) {
    const car = cars[n], seen = { id: car.id, x: car.x + O.x, z: car.z + O.z, y, angle: car.angle, speed: 8 };
    const { accepted, reason } = inspectTraffic(seen, 2 + car.driven / 8, [seen], [], car.id);
    asked++;
    // The backend lets a player in only within 2.5 m of the height it knows for the car.
    if (accepted.length && Math.abs(accepted[0].y - y) <= 2.5) continue;
    const why = accepted.length ? 'RUA_CARRO_OUTRO_NIVEL' : reason;
    refused[why] = (refused[why] ?? 0) + 1;
    rows.push({ why, ...car, x: +car.x.toFixed(1), z: +car.z.toFixed(1), y: +car.y.toFixed(2), wheels: y, server: accepted[0]?.y });
  }
  write('server.json', rows);
  console.log(JSON.stringify({ lanes: lanes.graph.paths.length, cars: asked, unmeasured: cars.length - asked, refused }));
  for (const row of rows.slice(0, Number(process.argv[2] ?? 10))) console.log(JSON.stringify(row));
  process.exitCode = rows.length || asked < cars.length ? 1 : 0;
}

if (process.argv[2] === '--wheels') wheels(process.argv[3]);
else main();
