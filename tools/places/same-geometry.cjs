// Does a change to shared road files reach the other maps? Builds the road mesh and walls of every challenge track, or of
// every Campos tile, from this tree and again with the files of another tree on top, and compares the bytes.
// node tools/places/same-geometry.cjs OTHER_TREE [campos]      Run it once with a file that must differ, or "same" proves nothing.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { build } = require('esbuild');
const root = path.resolve(__dirname, '../..'), other = path.resolve(process.argv[2]), campos = process.argv[3] === 'campos';
const TOWN = './src/app/services/places/campos-town/', CHALLENGES = './src/app/services/challenges/';
const circuit = fs.existsSync(path.join(root, CHALLENGES, 'circuit/circuit-track.ts'));
const entry = campos
  ? `import '${CHALLENGES}mountain/campos-fixture'; ${['world', 'ground', 'pack', 'road', 'pavement', 'deck', 'walls', 'access'].map(f => `export * from '${TOWN}town-${f}';`).join('')}
     export { drain } from './src/app/services/city/street-pacer'; export { MeshStandardMaterial } from 'three';`
  : `export { tracks, loadTrack } from '${CHALLENGES}mountain/mountain-tracks'; export { mountainRoute } from '${CHALLENGES}mountain/campos-route';
     ${circuit ? `export { loadCircuit } from '${CHALLENGES}circuit/circuit-pack'; export { circuitRoute } from '${CHALLENGES}circuit/circuit-track';` : ''}
     export { roadChunks } from './src/app/services/places/real-road/real-road'; export { pavement } from './src/app/services/places/real-road/road-mesh';
     export { TownBarriers } from '${TOWN}town-walls';`;
globalThis.fetch = async asset => {
  const file = path.join(root, 'public', String(asset).split('?')[0]);
  return { ok: fs.existsSync(file), json: async () => JSON.parse(fs.readFileSync(file)), arrayBuffer: async () => new Uint8Array(fs.readFileSync(file)).buffer };
};
const swapped = new Set();

async function load(name, over) {
  const outfile = path.join(__dirname, 'sao-paulo/out', `same-${campos ? 'campos' : 'tracks'}-${name}.cjs`);
  fs.mkdirSync(path.dirname(outfile), { recursive: true });
  const theirs = file => path.join(other, path.relative(root, file));
  const overlay = { name: 'overlay', setup(b) {
    if (!over) return;
    b.onResolve({ filter: /^\./ }, ({ path: name, resolveDir }) => {
      const file = path.resolve(resolveDir, name + '.ts');
      return !fs.existsSync(file) && fs.existsSync(theirs(file)) ? { path: file } : undefined;
    });
    b.onLoad({ filter: /\.ts$/ }, ({ path: file }) => {
      if (!fs.existsSync(theirs(file)) || fs.existsSync(file) && fs.readFileSync(theirs(file)).equals(fs.readFileSync(file))) return;
      swapped.add(path.relative(root, file));
      return { contents: fs.readFileSync(theirs(file), 'utf8'), loader: 'ts', resolveDir: path.dirname(file) };
    });
  } };
  await build({ stdin: { contents: entry, resolveDir: root }, bundle: true, platform: 'node', outfile, logLevel: 'error', loader: { '.glsl': 'text' }, plugins: [overlay] });
  return require(outfile);
}

const digest = () => crypto.createHash('sha256');
const add = (hash, a) => hash.update(Buffer.from(a.buffer, a.byteOffset, a.byteLength));
function addMesh(hash, { geometry, isInstancedMesh, instanceMatrix }) {
  if (!geometry) return;
  for (const name of Object.keys(geometry.attributes).sort()) add(hash.update(name), geometry.attributes[name].array);
  if (geometry.index) add(hash, geometry.index.array);
  if (isInstancedMesh) add(hash, instanceMatrix.array);
}
const normal = () => ({ x: 0, y: 0, set(x, y) { this.x = x; this.y = y; }, normalize() { const l = Math.hypot(this.x, this.y); this.x /= l; this.y /= l; } });
const pushed = (walls, hash, x, z, filter, level, n) => { const d = walls.push(x, z, 1.1, n, filter, undefined, level); hash.update(d ? `${d},${n.x},${n.y};` : '0;'); };

function towns(m) {
  const dir = path.join(root, 'public/assets/places/campos-town/v1'), read = f => JSON.parse(fs.readFileSync(path.join(dir, f)));
  const manifest = read('manifest.json'), pack = new m.TownPack(manifest, manifest.tiles.map(({ i, j }) => read(`t_${i}_${j}.json`))), world = new m.TownWorld(pack), prints = {};
  for (const { i, j } of manifest.tiles) {
    const tile = pack.tile(i, j), hash = digest(), ground = m.drain(m.townGround(world, tile, new m.MeshStandardMaterial())), walls = new m.TownBarriers(), deck = new m.TownDeck(), n = normal();
    const road = m.drain(m.townRoad(pack, tile, walls, world.route.sections[1], world.grade));
    for (const s of road.spans) deck.add(road.sections[s], road.sections[s + 1]);
    addMesh(hash, ground.mesh);
    for (const mesh of m.drain(m.townPavementMeshes(road, deck, new m.TownAccess(tile, ground.floor)))) addMesh(hash, mesh);
    for (let x = i * 480 - 240; x < i * 480 + 240; x += 3) for (let z = j * 360 - 180; z < j * 360 + 180; z += 3) for (const level of [NaN, ground.floor(x, z)]) pushed(walls, hash, x, z, false, level, n);
    prints[`campos ${i},${j}`] = hash.digest('hex');
  }
  return prints;
}

async function tracks(m) {
  const prints = {};
  for (const track of Object.keys(m.tracks)) {
    await m.loadTrack(track);
    for (const direction of ['down', 'up']) {
      const route = m.mountainRoute(track, direction), hash = digest(), walls = m.TownBarriers.fromRoad(route), n = normal();
      const { spans } = m.roadChunks(route, (x, z) => Math.floor(x / 160) + ',' + Math.floor(z / 160));
      for (const [, chunk] of [...spans].sort(([a], [b]) => a < b ? -1 : 1)) for (const rally of [false, true]) m.pavement(route, chunk, undefined, undefined, rally).traverse(o => addMesh(hash, o));
      for (const s of route.sections) for (let off = -12; off <= 12; off += .4) for (const [filter, level] of [[false, NaN], ['foot', NaN], [false, s.p.y]]) pushed(walls, hash, s.p.x + s.tz * off, s.p.z - s.tx * off, filter, level, n);
      prints[`${track} ${direction}`] = hash.digest('hex');
    }
  }
  if (circuit) prints.interlagos = digest().update(JSON.stringify(m.circuitRoute(await m.loadCircuit()), (_, v) => v instanceof Map ? [...v] : v)).digest('hex');
  return prints;
}

(async () => {
  const run = async over => { const m = await load(over ? 'theirs' : 'ours', over); return campos ? towns(m) : tracks(m); };
  const ours = await run(false), theirs = await run(true), moved = Object.keys(ours).filter(k => ours[k] !== theirs[k]);
  console.log('files taken from the other tree:', [...swapped].join(' ') || 'none');
  console.log(`${Object.keys(ours).length} built, ${moved.length} different`, moved.slice(0, 12).join(' | '));
  process.exitCode = moved.length ? 1 : 0;
})();
