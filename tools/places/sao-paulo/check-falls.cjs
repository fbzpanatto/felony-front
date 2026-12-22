// Slides a car sideways off every street, on every level, and lists where nothing stops it before a drop.
// Builds the walls and decks the way sao-paulo-stream.ts does and asks the game for the ground under the car.
// SHARD=k/n runs one part, AREA=x,z,r only the tiles around a point. OUT=file saves the spots as JSON.
const fs = require('node:fs'), path = require('node:path');
const { buildSync } = require('esbuild');
const repo = path.resolve(__dirname, '../../..'), out = path.join(__dirname, 'out');
fs.mkdirSync(out, { recursive: true });
const outfile = path.join(out, `town-falls${process.env.SHARD?.replace('/', '_') ?? ''}.cjs`);
buildSync({
  stdin: {
    contents: `
      export * from './src/app/services/places/campos-town/town-road';
      export * from './src/app/services/places/campos-town/town-pack';
      export * from './src/app/services/places/campos-town/town-pavement';
      export * from './src/app/services/places/campos-town/town-deck';
      export * from './src/app/services/places/campos-town/town-grade';
      export * from './src/app/services/places/campos-town/town-world';
      export * from './src/app/services/places/sao-paulo/level-seams';
      export * from './src/app/services/places/sao-paulo/tunnel-cuttings';
      export * from './src/app/services/places/sao-paulo/deck-ground';
      export { drain } from './src/app/services/city/street-pacer';
      export { Vector2 } from 'three';
    `,
    resolveDir: repo,
  },
  bundle: true, platform: 'node', outfile, logLevel: 'error', loader: { '.glsl': 'text' },
});
const m = require(outfile);
const root = path.join(repo, 'public/assets/places/sao-paulo/v1');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const tiles = manifest.tiles.map(({ i, j }) => JSON.parse(fs.readFileSync(path.join(root, `t_${i}_${j}.json`))));
const levels = [...new Set(Object.values(manifest.roads).map(road => road.level ?? 0))].filter(Boolean)
  .map(level => new m.TownPack(manifest, tiles.map(tile => ({ ...tile })), m.TOWN_WIDTHS, level));
const ground = new m.TownPack(manifest, tiles), packs = [ground, ...levels];
m.joinLevels(packs);
const world = new m.TownWorld(ground, { x: 0, y: 0, z: 0 }, null, levels);
const grades = new Map(levels.map(l => [l, new m.TownGrade(l)]));
const W = 480, D = 360, CAR = .9, STEP = .3, REACH = 18, VERGE = 3, DROP = 1.2;

const mounted = new Set();
function mount(i, j) {
  const id = i + ',' + j, tile = ground.tile(i, j);
  if (!tile || mounted.has(id)) return;
  mounted.add(id);
  const floor = (x, z) => ground.height(ground.tile(Math.round(x / W), Math.round(z / D)) ?? tile, x, z);
  for (const pack of packs) {
    const own = pack.tile(i, j), others = packs.filter(p => p !== pack);
    if (pack.level && !pack.spans(own).size) continue;
    const rails = new m.SeamBarriers(pack, others), deck = new m.TownDeck();
    const road = m.openSeams(pack, own, m.drain(m.townRoad(pack, own, rails, undefined, pack.level ? grades.get(pack) : world.grade)), m.onOtherLanes(pack, others));
    for (const k of road.spans) deck.add(road.sections[k], road.sections[k + 1]);
    m.drain(m.townPavementMeshes(road, deck));
    world.barriers.set(own, rails);
    world.decks.set(own, deck);
  }
  const near = m.openCuttings(ground, levels, i, j), shallow = near.filter(s => !m.sunken(s, floor));
  const decks = levels.filter(l => l.level > 0).flatMap(l => [...l.spans(l.tile(i, j), 20)]);
  m.cuttingWalls(m.openCuttings(ground, levels, i, j, 0), near, ground, levels, floor, world.barriers.get(tile), m.deckCeiling([...decks, ...shallow]), m.linedBeside(near, levels, i, j));
}

const normal = new m.Vector2();
const paved = (x, z) => packs.some(p => p.clearance(x, z, 1) < 0);
/** Where the car falls when it leaves the street sideways, or null when a wall or level ground holds it. */
function slide(x, z, nx, nz, y) {
  const pos = new m.Vector2(x, z);
  let off = 0, stuck = 0, bare = 0;
  while (off < REACH) {
    world.atHeight(y);
    pos.x += nx * STEP;
    pos.y += nz * STEP;
    world.collide(pos, CAR, normal);
    const next = (pos.x - x) * nx + (pos.y - z) * nz;
    if (next < off + STEP * .3) { if (++stuck > 4) return null; } else stuck = 0;
    off = Math.max(off, next);
    const floor = world.groundY(pos.x, pos.y);
    if (floor === null) return null;
    if (y - floor > DROP) return { x: pos.x, z: pos.y, from: y, to: floor };
    y = floor;
    bare = paved(pos.x, pos.y) ? 0 : bare + STEP;
    if (bare > VERGE) return null;
  }
  return null;
}

const [part, parts] = (process.env.SHARD ?? '0/1').split('/').map(Number);
const [ax, az, ar] = (process.env.AREA ?? '0,0,1e9').split(',').map(Number);
const order = manifest.tiles.map(({ i, j }) => [i, j]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  .filter(([i, j]) => Math.abs(i * W - ax) < W / 2 + ar && Math.abs(j * D - az) < D / 2 + ar);
const falls = [];
let slides = 0;
for (const [i, j] of order.slice(Math.floor(order.length * part / parts), Math.floor(order.length * (part + 1) / parts))) {
  for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) mount(u, v);
  for (const pack of packs) for (const s of pack.spans(pack.tile(i, j))) {
    if (Math.round((s.x + s.dx / 2) / W) !== i || Math.round((s.z + s.dz / 2) / D) !== j) continue;
    const length = Math.hypot(s.dx, s.dz), steps = Math.max(1, Math.round(length / 5));
    for (let k = 0; k < steps; k++) for (const side of [-1, 1]) {
      const t = (k + .5) / steps, nx = side * s.dz / length, nz = -side * s.dx / length;
      const start = s.radius + t * (s.endRadius - s.radius) - 1.6, x = s.x + t * s.dx + nx * start, z = s.z + t * s.dz + nz * start;
      if (Math.hypot(x - ax, z - az) > ar) continue;
      slides++;
      const fall = slide(x, z, nx, nz, s.y + t * s.dy);
      if (!fall) continue;
      const lands = packs.filter(p => p.clearance(fall.x, fall.z, 1) < 0 && Math.abs(p.streetLevel(fall.x, fall.z) - fall.to) < .5).map(p => p.level);
      falls.push({ x: +fall.x.toFixed(1), z: +fall.z.toFixed(1), level: pack.level, y: +fall.from.toFixed(1), drop: +(fall.from - fall.to).toFixed(1), metres: +(length / steps).toFixed(1), start: [+x.toFixed(1), +z.toFixed(1)], edge: +pack.clearance(fall.x, fall.z, 9).toFixed(1), lands: lands.length ? 'level ' + lands.join('+') : 'ground', name: s.road.name ?? '-' });
    }
  }
}
const total = falls.reduce((sum, f) => sum + f.metres, 0);
console.log(`${slides} slides: ${falls.length} fall more than ${DROP} m, ${total.toFixed(0)} m of open edge`);
for (const f of [...falls].sort((a, b) => b.drop - a.drop).slice(0, 25)) console.log(`  drop ${f.drop} m at ${f.x},${f.z} level ${f.level} y ${f.y} onto ${f.lands}, ${f.name}`);
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(falls));
process.exitCode = total > 100 ? 1 : 0;
