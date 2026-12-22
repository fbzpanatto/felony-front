// Wheel support across every lane of every layer (holes, steps, the wrong deck) and grade breaks along each street.
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const outfile = path.join(__dirname, 'out', 'town-surface-check.cjs');
buildSync({
  stdin: {
    contents: `
      export * from './src/app/services/places/campos-town/town-road';
      export * from './src/app/services/places/campos-town/town-pack';
      export * from './src/app/services/places/campos-town/town-walls';
      export * from './src/app/services/places/campos-town/town-pavement';
      export * from './src/app/services/places/campos-town/town-deck';
      export * from './src/app/services/places/campos-town/town-grade';
      export * from './src/app/services/places/campos-town/town-world';
      export { drain } from './src/app/services/city/street-pacer';
    `,
    resolveDir: path.resolve(__dirname, '../../..'),
  },
  bundle: true, platform: 'node', outfile, logLevel: 'error', loader: { '.glsl': 'text' },
});
const { joinLevels, TownPack, TOWN_WIDTHS, TownBarriers, townRoad, TownDeck, TownGrade, townPavementMeshes, TownWorld, drain } = require(outfile);
const root = process.env.ROOT ?? path.resolve(__dirname, '../../../public/assets/places', process.env.PLACE ?? 'sao-paulo', 'v1');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const tiles = manifest.tiles.map(({ i, j }) => JSON.parse(fs.readFileSync(path.join(root, `t_${i}_${j}.json`))));
const levels = [...new Set(Object.values(manifest.roads).map(r => r.level ?? 0))].filter(Boolean);
const layers = levels.map(level => new TownPack(manifest, tiles.map(t => ({ ...t })), TOWN_WIDTHS, level));
const ground = new TownPack(manifest, tiles);
joinLevels([ground, ...layers]);
const world = new TownWorld(ground, { x: 0, y: 0, z: 0 }, null, layers);
const grades = new Map([[ground, world.grade], ...layers.map(l => [l, new TownGrade(l)])]);
const W = 480, D = 360;
const STEP = Number(process.env.STEP ?? 2), TOLERANCE = Number(process.env.TOLERANCE ?? .3), BREAK = Number(process.env.BREAK ?? .06);
const only = process.argv[2]?.split(',').map(Number);

function mount(pack, i, j) {
  const tile = pack.tile(i, j);
  if (!tile || world.decks.has(tile)) return;
  const rails = new TownBarriers();
  const road = drain(townRoad(pack, tile, rails, undefined, grades.get(pack)));
  const deck = new TownDeck();
  for (const k of road.spans) deck.add(road.sections[k], road.sections[k + 1]);
  drain(townPavementMeshes(road, deck));
  world.decks.set(tile, deck);
  world.barriers.set(tile, rails);
  if (!pack.level) world.floors.set(tile, (x, z) => pack.height(tile, x, z));
}
function evict(i, j) {
  for (const pack of [ground, ...layers]) {
    const tile = pack.tile(i, j);
    world.decks.delete(tile);
    world.barriers.delete(tile);
    world.floors.delete(tile);
  }
}

const holes = [], breaks = [];
let probes = 0;
const order = manifest.tiles.slice().sort((a, b) => a.i - b.i || a.j - b.j);
let column = -Infinity;
for (const { i, j } of order) {
  if (only && (i !== only[0] || j !== only[1])) continue;
  if (i !== column) {
    for (const t of manifest.tiles) if (t.i <= i - 2) evict(t.i, t.j);
    column = i;
  }
  for (const pack of [ground, ...layers]) for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) mount(pack, u, v);
  for (const pack of [ground, ...layers]) {
    const tile = pack.tile(i, j);
    for (const s of pack.spans(tile)) {
      const length = Math.hypot(s.dx, s.dz), nx = s.dz / length, nz = -s.dx / length;
      const steps = Math.max(1, Math.round(length / STEP));
      for (let k = 0; k <= steps; k++) {
        const t = (k + .5) / (steps + 1), half = (s.radius + (s.endRadius - s.radius) * t) - .9;
        for (const f of [-.85, -.4, 0, .4, .85]) {
          const x = s.x + s.dx * t + nx * half * f, z = s.z + s.dz * t + nz * half * f, y = s.y + s.dy * t;
          world.atHeight(y);
          const got = world.groundY(x, z);
          probes++;
          if (got === null || Math.abs(got - y) > TOLERANCE) holes.push({ level: pack.level, x: +x.toFixed(1), z: +z.toFixed(1), road: +y.toFixed(2), support: got === null ? null : +got.toFixed(2), name: s.road.name ?? null });
        }
      }
      // Grade break where this span hands over to the next one of the same street.
      for (const o of pack.connections.get(s.b) ?? []) {
        if (o === s || o.a !== s.b || o.road !== s.road || pack.degree.get(s.b) !== 2) continue;
        const g1 = s.dy / length, g2 = o.dy / Math.hypot(o.dx, o.dz);
        if (Math.abs(g2 - g1) > BREAK) breaks.push({ level: pack.level, x: +(s.x + s.dx).toFixed(1), z: +(s.z + s.dz).toFixed(1), from: +g1.toFixed(3), to: +g2.toFixed(3), name: s.road.name ?? null });
      }
    }
  }
}
const cluster = (list) => {
  const out = [];
  for (const h of list) {
    const c = out.find(c => c.level === h.level && Math.hypot(c.x - h.x, c.z - h.z) < 12);
    if (c) c.n++; else out.push({ ...h, n: 1 });
  }
  return out;
};
const holeSpots = cluster(holes), breakSpots = cluster(breaks);
const deep = holes.filter(h => h.support === null || Math.abs(h.support - h.road) > 1).length, none = holes.filter(h => h.support === null).length;
console.log(`${deep} probes off by more than 1 m, ${none} with no support at all`);
console.log(`${probes} probes, ${holes.length} off the road surface at ${holeSpots.length} spots; ${breaks.length} grade breaks above ${BREAK} at ${breakSpots.length} spots`);
fs.writeFileSync(path.join(__dirname, 'out', 'surface.json'), JSON.stringify({ holes: holeSpots, breaks: breakSpots }));
for (const h of holeSpots.sort((a, b) => b.n - a.n).slice(0, 15)) console.log('hole', JSON.stringify(h));
for (const b of breakSpots.slice(0, 10)) console.log('break', JSON.stringify(b));
process.exitCode = holes.length || breaks.length ? 1 : 0;
