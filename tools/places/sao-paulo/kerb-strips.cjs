// node kerb-strips.cjs OUT : the road strips of every level, exactly as the client lays them out, for kerb_outline.py.
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const out = path.resolve(process.argv[2]);
buildSync({
  stdin: {
    contents: `
      export { endpoint, section, sectionCount } from './src/app/services/places/campos-town/town-road';
      export { joinLevels, TownPack, TOWN_WIDTHS } from './src/app/services/places/campos-town/town-pack';
    `,
    resolveDir: path.resolve(__dirname, '../../..'),
  },
  bundle: true, platform: 'node', outfile: out + '.cjs', logLevel: 'error',
});
const { endpoint, section, sectionCount, joinLevels, TownPack, TOWN_WIDTHS } = require(out + '.cjs');
const root = path.resolve(__dirname, '../../../public/assets/places/sao-paulo/v1');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const tiles = manifest.tiles.map(({ i, j }) => JSON.parse(fs.readFileSync(path.join(root, `t_${i}_${j}.json`))));
const levels = [...new Set(Object.values(manifest.roads).map(road => road.level ?? 0))].sort((a, b) => a - b);
const packs = levels.map(level => new TownPack(manifest, level ? tiles.map(tile => ({ ...tile })) : tiles, TOWN_WIDTHS, level));
joinLevels(packs);
const grade = { at: () => 0 }, gaps = new Map(), spans = [], sections = [];
for (const pack of packs) {
  const seen = new Set();
  for (const { i, j } of tiles) for (const span of pack.spans(pack.tile(i, j))) seen.add(span);
  for (const span of seen) {
    const a = endpoint(pack, span, false, gaps), b = endpoint(pack, span, true, gaps);
    const length = 1 / Math.sqrt(span.invLengthSq), count = sectionCount(span, a, b);
    spans.push([pack.level, span.a, span.b, count + 1, span.road.bridge && span.road.bridge !== 'no' ? 2 : span.road.junction === 'roundabout' ? 1 : 0]);
    for (let i = 0; i <= count; i++) {
      const { p, tx, tz, radius } = section(a, b, span, length, i, count, grade);
      sections.push(p.x, p.y, p.z, tx, tz, radius);
    }
  }
}
fs.writeFileSync(out + '.json', JSON.stringify(spans));
fs.writeFileSync(out + '.bin', Buffer.from(new Float64Array(sections).buffer));
