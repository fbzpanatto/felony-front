const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const out = path.join(__dirname, 'out');
fs.mkdirSync(out, { recursive: true });
const outfile = path.join(out, `town-roads${process.env.SHARD?.replace('/','_') ?? ''}.cjs`);
buildSync({
  stdin: {
    contents: `
      export * from './src/app/services/places/campos-town/town-road';
      export * from './src/app/services/places/campos-town/town-pack';
      export * from './src/app/services/places/campos-town/town-grade';
      export * from './src/app/services/places/campos-town/town-walls';
      export * from './src/app/services/places/campos-town/town-pavement';
      export * from './src/app/services/places/campos-town/town-deck';
      export { drain } from './src/app/services/city/street-pacer';
    `,
    resolveDir: path.resolve(__dirname, '../../..'),
  },
  bundle: true, platform: 'node', outfile, logLevel: 'error',
});
const { joinLevels, TownPack, TownGrade, TOWN_WIDTHS, TownBarriers, townRoad, TownDeck, townPavementMeshes, drain } = require(outfile);
const root = path.resolve(__dirname, '../../../public/assets/places/sao-paulo/v1');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const tiles = manifest.tiles.map(({ i, j }) => JSON.parse(fs.readFileSync(path.join(root, `t_${i}_${j}.json`))));
const start = performance.now();
const levels = [...new Set(Object.values(manifest.roads).map(road => road.level ?? 0))].sort((a, b) => a - b);
const packs = levels.map(level => new TownPack(manifest, level ? tiles.map(tile => ({ ...tile })) : tiles, TOWN_WIDTHS, level));
joinLevels(packs);
console.log(`${packs.length} layers (${levels.join(', ')}), ${Math.round(performance.now() - start)} ms`);
const failures = [];
const [SK, SN] = (process.env.SHARD ?? '0/1').split('/').map(Number);
// Rua Rino Pieralini (r 6.24) ends square on Rua Capitão Cavalcanti (r 4.75): its round cap would bulge the far kerb.
const ground = packs[levels.indexOf(0)];
if (ground.clearance(-2324.8 + .18 * 5.25, 7472.6 + .98 * 5.25) <= 0) failures.push('wide arm cap bulges the far kerb at node 387903254');
let sections = 0, worst = 0, total = 0;
const grades = new Map(packs.map(pack => [pack, new TownGrade(pack)]));
for (const pack of packs) for (const { i, j } of manifest.tiles.filter((_, k) => k % SN === SK)) {
  const tile = pack.tile(i, j);
  if (!pack.spans(tile).size) continue;
  const t0 = performance.now();
  try {
    const steps = townRoad(pack, tile, new TownBarriers(), undefined, grades.get(pack));
    let step = steps.next();
    while (!step.done) step = steps.next();
    const streets = step.value;
    const deck = new TownDeck();
    for (const index of streets.spans) deck.add(streets.sections[index], streets.sections[index + 1]);
    drain(townPavementMeshes(streets, deck));
    sections += streets.sections.length;
  } catch (error) {
    failures.push(`level ${pack.level} ${tile.i},${tile.j}: ${error.message}`);
  }
  worst = Math.max(worst, performance.now() - t0);
  total += performance.now() - t0;
}
console.log(`${tiles.length} tiles x ${packs.length} layers, ${sections} sections, ${Math.round(total / 1000)} s of building, worst tile ${Math.round(worst)} ms, ${failures.length} failures`);
for (const f of failures.slice(0, 10)) console.log(f);
process.exitCode = failures.length ? 1 : 0;
