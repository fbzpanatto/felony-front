const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const outfile = path.join(__dirname, 'out', 'town-cuttings.cjs');
buildSync({
  stdin: { contents: `export * from './src/app/services/places/campos-town/town-pack';
    export * from './src/app/services/places/sao-paulo/level-seams';
    export * from './src/app/services/places/sao-paulo/deck-ground';
    export * from './src/app/services/places/sao-paulo/tunnel-cuttings';`, resolveDir: path.resolve(__dirname, '../../..') },
  bundle: true, platform: 'node', outfile, logLevel: 'error', loader: { '.glsl': 'text' },
});
const { joinLevels, TownPack, TOWN_WIDTHS, SeamBarriers, openCuttings, cuttingWalls, deckCeiling, linedBeside, sunken } = require(outfile);
const root = path.resolve(__dirname, '../../../public/assets/places/sao-paulo/v1');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const tiles = manifest.tiles.map(({ i, j }) => JSON.parse(fs.readFileSync(path.join(root, `t_${i}_${j}.json`))));
const levels = [...new Set(Object.values(manifest.roads).map(r => r.level ?? 0))].filter(Boolean);
const layers = levels.map(level => new TownPack(manifest, tiles.map(t => ({ ...t })), TOWN_WIDTHS, level));
const ground = new TownPack(manifest, tiles);
joinLevels([ground, ...layers]);
let cuts = 0, walls = 0, clash = 0, metres = 0;
const clashes = [], portals = [];
for (const { i, j } of manifest.tiles) {
  const tile = ground.tile(i, j);
  const floor = (x, z) => { const t = ground.tile(Math.round(x / 480), Math.round(z / 360)) ?? tile; return ground.height(t, x, z); };
  const own = openCuttings(ground, layers, i, j, 0);
  if (!own.length) continue;
  cuts += own.length;
  for (const s of own) metres += Math.hypot(s.dx, s.dz);
  const near = new Set(openCuttings(ground, layers, i, j));
  for (const s of own) for (const [node, t] of [[s.a, 0], [s.b, 1]]) {
    if (layers.some(l => l.connections.get(node)?.some(o => o !== s && !near.has(o))) && portals.length < 400)
      portals.push(`${s.road.name ?? '?'} ${Math.round(s.x + t * s.dx)},${Math.round(s.z + t * s.dz)} y ${(s.y + t * s.dy).toFixed(1)} ground ${floor(s.x + t * s.dx, s.z + t * s.dz).toFixed(1)}`);
  }
  const rails = new SeamBarriers(ground, layers);
  const decks = layers.filter(l => l.level > 0).flatMap(l => [...l.spans(l.tile(i, j), 20)]);
  const ceiling = deckCeiling([...decks, ...[...near].filter(s => !sunken(s, floor))]);
  const mesh = cuttingWalls(own, [...near], ground, layers, floor, rails, ceiling, linedBeside([...near], layers, i, j));
  if (!mesh) continue;
  const edges = new Set([...rails.grid.values()].flat());
  walls += edges.size;
  for (const e of edges) {
    const x = e.x + e.dx / 2, z = e.z + e.dz / 2;
    if (ground.clearance(x, z, 1) < -.5) { clash++; if (clashes.length < 8) clashes.push(`${Math.round(x)},${Math.round(z)}`); }
  }
}
console.log(`${cuts} open tunnel spans, ${(metres / 1000).toFixed(2)} km, ${walls} side walls, ${clash} side walls inside a ground street`);
console.log(clashes.join('  '));
console.log(`${portals.length} portal candidates`);
for (const p of portals.filter(p => /T[uú]nel|Passagem/.test(p)).slice(0, 10)) console.log(p);
process.exitCode = clash ? 1 : 0;
