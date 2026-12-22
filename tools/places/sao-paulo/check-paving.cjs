// Bare ground inside the kerbs: points the kerb line encloses that no asphalt covers (brown patches at junctions).
// OPEN=1 looks for holes beside the asphalt instead: ground up to 1 m out that no asphalt, gutter or kerb covers.
// node check-paving.cjs [--json]   AREA=x,z limits the run to tiles within 400 m. PLACE=campos-town for the reference.
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
// SHARD=k/n checks one part of the tiles, so that parts can run at the same time.
const [shard, shards] = (process.env.SHARD ?? '0/1').split('/').map(Number), part = shards > 1 ? `-${shard}` : '';
const outfile = path.join(__dirname, 'out', `town-paving-check${part}.cjs`);
buildSync({
  stdin: {
    contents: `
      export * from './src/app/services/places/campos-town/town-road';
      export * from './src/app/services/places/campos-town/town-pack';
      export * from './src/app/services/places/campos-town/town-walls';
      export * from './src/app/services/places/campos-town/town-pavement';
      export * from './src/app/services/places/campos-town/town-deck';
      export * from './src/app/services/places/campos-town/town-grade';
      export { drain } from './src/app/services/city/street-pacer';
      export { RoadSurfaceIndex } from './src/app/services/places/real-road/road-surface-index';
      export { openSeams, onOtherLanes } from './src/app/services/places/sao-paulo/level-seams';
    `,
    resolveDir: path.resolve(__dirname, '../../..'),
  },
  bundle: true, platform: 'node', outfile, logLevel: 'error', loader: { '.glsl': 'text' },
});
const { joinLevels, TownPack, TOWN_WIDTHS, TownBarriers, townRoad, TownDeck, TownGrade, townPavementMeshes, drain, RoadSurfaceIndex, openSeams, onOtherLanes } = require(outfile);
const root = path.resolve(__dirname, '../../../public/assets/places', process.env.PLACE ?? 'sao-paulo', 'v1');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const tiles = manifest.tiles.map(({ i, j }) => JSON.parse(fs.readFileSync(path.join(root, `t_${i}_${j}.json`))));
const levels = [0, ...new Set(Object.values(manifest.roads).map(r => r.level ?? 0))].filter((l, k, a) => a.indexOf(l) === k);
const W = 480, D = 360, STEP = .5, OPEN = !!process.env.OPEN, INSIDE = Number(process.env.INSIDE ?? (OPEN ? -1 : .4)), MIN_AREA = Number(process.env.MIN_AREA ?? 1);
const area = process.env.AREA?.split(',').map(Number);

const found = [];
const packs = levels.map(level => level ? new TownPack(manifest, tiles.map(t => ({ ...t })), TOWN_WIDTHS, level) : new TownPack(manifest, tiles));
joinLevels(packs);
for (const pack of packs) {
  const level = pack.level ?? 0;
  // Ground a structure also claims is a cutting or lies under a deck: judged by the structure's own pass.
  const others = packs.filter(p => p !== pack);
  const grade = level ? new TownGrade(pack) : undefined;
  const decks = new Map();
  const deckAt = (i, j) => {
    const key = `${i},${j}`;
    if (decks.has(key)) return decks.get(key);
    const tile = pack.tile(i, j);
    let deck = null;
    if (tile && pack.spans(tile).size) {
      let road = drain(townRoad(pack, tile, new TownBarriers(), undefined, grade));
      if (OPEN) road = openSeams(pack, tile, road, onOtherLanes(pack, others));
      if (road.spans.length) {
        deck = new TownDeck();
        for (const k of road.spans) deck.add(road.sections[k], road.sections[k + 1]);
        const meshes = drain(townPavementMeshes(road, deck));
        if (OPEN) {
          const covers = meshes.map(m => new RoadSurfaceIndex(m.geometry.getAttribute('position'), m.geometry.index));
          for (const c of covers) drain(c.build(() => true));
          deck.pavementY = (x, z) => Math.max(...covers.map(c => c.localHeight(x, z)));
        }
      }
    }
    decks.set(key, deck);
    return deck;
  };
  const all = manifest.tiles.slice().sort((a, b) => a.i - b.i || a.j - b.j);
  const order = all.slice(all.length * shard / shards, all.length * (shard + 1) / shards);
  for (const { i, j } of order) {
    if (area && Math.hypot(i * W - area[0], j * D - area[1]) > 400) continue;
    for (const key of decks.keys()) if (+key.split(',')[0] < i - 1) decks.delete(key);
    if (!deckAt(i, j)) continue;
    const near = [];
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const d = deckAt(i + di, j + dj); if (d) near.push(d); }
    const nx = W / STEP, nz = D / STEP, x0 = i * W - W / 2, z0 = j * D - D / 2;
    const bare = new Uint8Array(nx * nz);
    for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
      const x = x0 + (a + .5) * STEP, z = z0 + (b + .5) * STEP;
      if (pack.clearance(x, z) > -INSIDE) continue;
      if (others.some(p => p.clearance(x, z) < .5)) continue;
      if (near.some(d => Number.isFinite(d.pavementY(x, z)))) continue;
      bare[a * nz + b] = 1;
    }
    // Clusters of bare cells, 8-connected.
    const seen = new Uint8Array(nx * nz);
    for (let start = 0; start < bare.length; start++) {
      if (!bare[start] || seen[start]) continue;
      const stack = [start];
      seen[start] = 1;
      let n = 0, sx = 0, sz = 0;
      while (stack.length) {
        const c = stack.pop(), a = Math.floor(c / nz), b = c % nz;
        n++; sx += a; sz += b;
        for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) {
          const a2 = a + da, b2 = b + db;
          if (a2 < 0 || b2 < 0 || a2 >= nx || b2 >= nz) continue;
          const c2 = a2 * nz + b2;
          if (bare[c2] && !seen[c2]) { seen[c2] = 1; stack.push(c2); }
        }
      }
      const m2 = n * STEP * STEP;
      if (m2 < MIN_AREA) continue;
      found.push({ kind: 'bare', tile: `${i},${j}${level ? '@' + level : ''}`, x: +(x0 + (sx / n + .5) * STEP).toFixed(1), z: +(z0 + (sz / n + .5) * STEP).toFixed(1), score: +m2.toFixed(1) });
    }
  }
}
found.sort((a, b) => b.score - a.score);
fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'out', `${process.env.PLACE ?? 'sao-paulo'}-paving${part}.json`), JSON.stringify(found));
const total = found.reduce((s, f) => s + f.score, 0);
console.log(`bare ${found.length} patches, ${total.toFixed(0)} m² inside the kerbs without asphalt`);
if (process.argv.includes('--json')) for (const f of found.slice(0, 40)) console.log(JSON.stringify(f));
