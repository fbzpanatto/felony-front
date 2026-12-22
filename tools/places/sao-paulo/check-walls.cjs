// Drives the centre of every lane of the pack and lists where a kerb or a wall of another road pushes the car.
// Lane centres are free by construction, so every push is an invisible wall.
// Also lists kerbs that leave the height of every street beside them, such as a parapet that sags to the ground.
// SHARD=k/n runs one part.
const fs = require('node:fs'), path = require('node:path');
const { buildSync } = require('esbuild');
const repo = path.resolve(__dirname, '../../..'), out = path.join(__dirname, 'out');
fs.mkdirSync(out, { recursive: true });
const outfile = path.join(out, `town-walls${process.env.SHARD?.replace('/', '_') ?? ''}.cjs`);
buildSync({
  stdin: {
    contents: `
      export * from './src/app/services/places/campos-town/town-road';
      export * from './src/app/services/places/campos-town/town-pack';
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
const { joinLevels, TownPack, TOWN_WIDTHS, townRoad, TownWorld, SeamBarriers, openCuttings, sunken, linedBeside, cuttingWalls, deckCeiling, drain, Vector2 } = require(outfile);
const root = path.join(repo, 'public/assets/places/sao-paulo/v1');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const tiles = manifest.tiles.map(({ i, j }) => JSON.parse(fs.readFileSync(path.join(root, `t_${i}_${j}.json`))));
const levels = [...new Set(Object.values(manifest.roads).map(road => road.level ?? 0))].filter(Boolean)
  .map(level => new TownPack(manifest, tiles.map(tile => ({ ...tile })), TOWN_WIDTHS, level));
const ground = new TownPack(manifest, tiles), packs = [ground, ...levels];
joinLevels(packs);
const world = new TownWorld(ground, { x: 0, y: 0, z: 0 }, null, levels);
const W = 480, D = 360, PUSH = .15, STEP = 4, BESIDE = 3.5, SAG = 2;

const spots = new Map();
let probes = 0;
function report(kind, x, z, pack, metres, worst, detail) {
  const at = [kind, Math.round(x / 25), Math.round(z / 25), pack.level].join(), spot = spots.get(at) ?? { kind, metres: 0, worst: 0 };
  const line = `${kind} ${worst.toFixed(2)} m at ${x.toFixed(0)},${z.toFixed(0)} level ${pack.level} ${detail}`;
  spots.set(at, { kind, metres: spot.metres + metres, worst: Math.max(worst, spot.worst), line: worst > spot.worst ? line : spot.line });
}

function sagging(pack, tile, rails) {
  const spans = [...pack.spans(tile, 60)];
  for (const e of new Set([...rails.grid.values()].flat())) {
    const x = e.x + e.dx / 2, z = e.z + e.dz / 2, top = (e.top + e.endTop) / 2;
    let off = Infinity;
    for (const s of spans) {
      const t = Math.max(0, Math.min(1, ((x - s.x) * s.dx + (z - s.z) * s.dz) * s.invLengthSq));
      if (Math.hypot(x - s.x - t * s.dx, z - s.z - t * s.dz) - s.radius - t * (s.endRadius - s.radius) < BESIDE) off = Math.min(off, Math.abs(s.y + t * s.dy - top));
    }
    if (off > SAG && off < Infinity) report('sags', x, z, pack, Math.hypot(e.dx, e.dz), off, '');
  }
}

const [part, parts] = (process.env.SHARD ?? '0/1').split('/').map(Number);
const order = manifest.tiles.map(({ i, j }) => [i, j]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const mine = order.slice(Math.floor(order.length * part / parts), Math.floor(order.length * (part + 1) / parts));
const own = new Set(mine.map(String));

const mounted = new Set();
function mount(i, j) {
  const id = i + ',' + j, tile = ground.tile(i, j);
  if (!tile || mounted.has(id)) return;
  mounted.add(id);
  const floor = (x, z) => ground.height(ground.tile(Math.round(x / W), Math.round(z / D)) ?? tile, x, z);
  for (const pack of packs) {
    const rails = new SeamBarriers(pack, packs.filter(p => p !== pack));
    drain(townRoad(pack, pack.tile(i, j), rails));
    world.barriers.set(pack.tile(i, j), rails);
    if (own.has(id)) sagging(pack, pack.tile(i, j), rails);
  }
  const near = openCuttings(ground, levels, i, j), shallow = near.filter(s => !sunken(s, floor));
  const decks = levels.filter(l => l.level > 0).flatMap(l => [...l.spans(l.tile(i, j), 20)]);
  cuttingWalls(openCuttings(ground, levels, i, j, 0), near, ground, levels, floor, world.barriers.get(tile), deckCeiling([...decks, ...shallow]), linedBeside(near, levels, i, j));
}

const push = new Vector2();
for (const [i, j] of mine) {
  for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) mount(u, v);
  for (const pack of packs) for (const s of pack.spans(pack.tile(i, j))) {
    if (Math.round((s.x + s.dx / 2) / W) !== i || Math.round((s.z + s.dz / 2) / D) !== j) continue;
    const length = Math.hypot(s.dx, s.dz), lanes = Math.max(1, Math.round(2 * Math.min(s.radius, s.endRadius) / s.laneWidth - .05));
    const steps = Math.max(1, Math.round(length / STEP));
    for (let k = 0; k < steps * lanes; k++) {
      const t = (Math.floor(k / lanes) + .5) / steps, off = (k % lanes + .5 - lanes / 2) * s.laneWidth, y = s.y + t * s.dy;
      const x = s.x + t * s.dx + s.dz / length * off, z = s.z + t * s.dz - s.dx / length * off;
      world.atHeight(y);
      probes++;
      const depth = world.push(x, z, .9, push);
      if (depth > PUSH) report('pushes', x, z, pack, length / steps, depth, `y ${y.toFixed(1)} ${s.road.name ?? '-'}`);
    }
  }
}
const all = [...spots.values()].sort((a, b) => b.metres - a.metres);
const total = kind => all.filter(s => s.kind === kind).reduce((sum, s) => sum + s.metres, 0);
console.log(`${probes} lane probes: walls push over ${total('pushes').toFixed(0)} m of lane, ${total('sags').toFixed(0)} m of kerb off its street`);
for (const s of all.slice(0, 25)) console.log(`  ${s.metres.toFixed(0)} m, ${s.line}`);
process.exitCode = total('pushes') > 20 || total('sags') > 20 ? 1 : 0;
