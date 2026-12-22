// Kerbs drawn across the lanes of a road that runs on at the same height on another level: node scan-seams.cjs [SHARD=k/n]
const fs = require('node:fs'), path = require('node:path');
const { buildSync } = require('esbuild');
const outfile = path.join(__dirname, 'out', `town-seams${(process.env.SHARD ?? '').replace('/', '-')}.cjs`);
buildSync({ stdin: { contents: `
    export * from './src/app/services/places/campos-town/town-world';
    export * from './src/app/services/places/campos-town/town-walls';
    export * from './src/app/services/places/campos-town/town-road';
    export * from './src/app/services/places/campos-town/town-pack';
    export * from './src/app/services/places/campos-town/town-grade';
    export * from './src/app/services/places/sao-paulo/level-seams';
    export { drain } from './src/app/services/city/street-pacer';
    export { RAIL_OFFSET } from './src/app/services/places/real-road/real-road';`, resolveDir: path.resolve(__dirname, '../../..') },
  bundle: true, platform: 'node', outfile, logLevel: 'error', loader: { '.glsl': 'text' } });
const { joinLevels, TownWorld, TownPack, TownBarriers, TownGrade, TOWN_WIDTHS, townRoad, onOtherLanes, openSeams, drain, RAIL_OFFSET } = require(outfile);
const root = process.env.PACK ?? path.resolve(__dirname, '../../../public/assets/places/sao-paulo/v1');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const tiles = manifest.tiles.map(({ i, j }) => JSON.parse(fs.readFileSync(path.join(root, `t_${i}_${j}.json`))));
const levels = [...new Set(Object.values(manifest.roads).map(r => r.level ?? 0))].filter(Boolean);
const layers = levels.map(level => new TownPack(manifest, tiles.map(t => ({ ...t })), TOWN_WIDTHS, level));
const ground = new TownPack(manifest, tiles);
joinLevels([ground, ...layers]);
const world = new TownWorld(ground, { x: 0, y: 0, z: 0 }, null, layers);
const packs = [ground, ...layers];
const [k, n] = (process.env.SHARD ?? '0/1').split('/').map(Number);
const INSIDE = 1.5, SAME = 1;
const jobs = packs.flatMap(pack => manifest.tiles.filter(({ i, j }) => pack.spans(pack.tile(i, j)).size && packs.some(o => o !== pack && o.spans(o.tile(i, j)).size)).map(({ i, j }) => ({ pack, i, j })));
const hits = [];
jobs.forEach(({ pack, i, j }, index) => {
  if (index % n !== k) return;
  const tile = pack.tile(i, j), others = packs.filter(o => o !== pack);
  const road = openSeams(pack, tile, drain(townRoad(pack, tile, new TownBarriers(), undefined, pack === ground ? world.grade : new TownGrade(pack))), process.env.OLD ? () => false : onOtherLanes(pack, others));
  for (const s of road.spans) {
    const a = road.sections[s], b = road.sections[s + 1];
    for (const side of [-1, 1]) {
      if (road.skipEdge(a, side)) continue;
      const tip = o => { const r = side * (o.radius + RAIL_OFFSET); return [o.p.x + o.tz * r, o.p.z - o.tx * r, o.p.y]; };
      const [u, v] = [tip(a), tip(b)], len = Math.hypot(u[0] - v[0], u[1] - v[1]);
      if (len < .05) continue;
      const [x, z, y] = [0, 1, 2].map(c => (u[c] + v[c]) / 2);
      const over = others.find(o => o.clearance(x, z, 3) < -INSIDE && Math.abs(o.streetLevel(x, z) - y) < SAME);
      if (over) hits.push({ x, z, len, level: pack.level, other: over.level });
    }
  }
});
fs.writeFileSync(path.join(__dirname, 'out', `seams-${k}.json`), JSON.stringify(hits));
