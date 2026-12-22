// Sidewalks that fold or tilt, and loose bits of kerb: node scan-walks.cjs [SHARD=k/n] [AREA=x,z,r] [rows]
const fs = require('node:fs'), path = require('node:path');
const { buildSync } = require('esbuild');
const outfile = path.join(__dirname, 'out', `town-walks${(process.env.SHARD ?? '').replace('/', '-')}.cjs`);
buildSync({ stdin: { contents: `
    export * from './src/app/services/places/campos-town/town-world';
    export * from './src/app/services/places/campos-town/town-road';
    export * from './src/app/services/places/campos-town/town-pack';
    export * from './src/app/services/places/campos-town/town-grade';
    export * from './src/app/services/places/sao-paulo/level-seams';
    export { drain } from './src/app/services/city/street-pacer';
    export { RAIL_OFFSET } from './src/app/services/places/real-road/real-road';`, resolveDir: path.resolve(__dirname, '../../..') },
  bundle: true, platform: 'node', outfile, logLevel: 'error', loader: { '.glsl': 'text' } });
const { joinLevels, TownWorld, TownPack, TownGrade, TOWN_WIDTHS, townRoad, onOtherLanes, openSeams, SeamBarriers, drain, RAIL_OFFSET } = require(outfile);
const root = process.env.PACK ?? path.resolve(__dirname, '../../../public/assets/places/sao-paulo/v1');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const tiles = manifest.tiles.map(({ i, j }) => JSON.parse(fs.readFileSync(path.join(root, `t_${i}_${j}.json`))));
const levels = [...new Set(Object.values(manifest.roads).map(r => r.level ?? 0))].filter(Boolean);
const layers = levels.map(level => new TownPack(manifest, tiles.map(t => ({ ...t })), TOWN_WIDTHS, level));
const ground = new TownPack(manifest, tiles), packs = [ground, ...layers];
joinLevels(packs);
const world = new TownWorld(ground, { x: 0, y: 0, z: 0 }, null, layers);
const [part, parts] = (process.env.SHARD ?? '0/1').split('/').map(Number), [ax, az, reach] = (process.env.AREA ?? '0,0,1e9').split(',').map(Number);
const LOOSE = 5, TILT = .12, RIM = .6;
const hits = { fold: [], tilt: [], loose: [] };
manifest.tiles.filter(({ i, j }) => Math.abs(i * 480 - ax) < 240 + reach && Math.abs(j * 360 - az) < 180 + reach).forEach(({ i, j }, index) => {
  if (index % parts === part) for (const pack of packs) scan(pack, pack.tile(i, j));
});

function scan(pack, tile) {
  if (!pack.spans(tile).size) return;
  const others = packs.filter(p => p !== pack), grade = pack === ground ? world.grade : new TownGrade(pack);
  const road = openSeams(pack, tile, drain(townRoad(pack, tile, new SeamBarriers(pack, others), undefined, grade)), onOtherLanes(pack, others));
  const edges = [], at = new Map(), key = p => Math.round(p[0] * 20) + ',' + Math.round(p[1] * 20);
  for (const k of road.spans) for (const side of [-1, 1]) {
    const a = road.sections[k], b = road.sections[k + 1];
    if (road.skipEdge(a, side)) continue;
    const point = (s, extra) => { const r = side * (s.radius + RAIL_OFFSET + extra); return [s.p.x + s.tz * r, s.p.z - s.tx * r, s.p.y]; };
    const wide = [road.walkWidth(a, side), road.walkWidth(b, side)], kerb = [point(a, 0), point(b, 0)], outer = [point(a, wide[0]), point(b, wide[1])];
    const run = [0, 1].map(c => kerb[1][c] - kerb[0][c]), metres = Math.hypot(...run), hit = { x: kerb[0][0], z: kerb[0][1], level: pack.level, metres };
    if (metres < 1e-4) continue;
    if (run[0] * (outer[1][0] - outer[0][0]) + run[1] * (outer[1][1] - outer[0][1]) < 0) hits.fold.push(hit);
    if (!road.flatWalk && Math.abs(road.level(...outer[0].slice(0, 2), a.p.y) - road.level(...kerb[0].slice(0, 2), a.p.y)) > TILT * wide[0]) hits.tilt.push(hit);
    edges.push({ ...hit, kerb });
    for (const p of kerb) at.set(key(p), [...at.get(key(p)) ?? [], edges.length - 1]);
  }
  const seen = new Set();
  edges.forEach((first, start) => {
    if (seen.has(start)) return;
    const chain = [], stack = [start];
    seen.add(start);
    while (stack.length) {
      const e = edges[stack.pop()];
      chain.push(e);
      for (const p of e.kerb) for (const o of at.get(key(p))) if (!seen.has(o)) { seen.add(o); stack.push(o); }
    }
    const metres = chain.reduce((sum, e) => sum + e.metres, 0);
    const rim = Math.min(...chain.flatMap(e => e.kerb.map(([x, z]) => Math.min(x - tile.minX, tile.minX + 480 - x, z - tile.minZ, tile.minZ + 360 - z))));
    if (metres < LOOSE && rim > RIM) hits.loose.push({ ...first, metres });
  });
}
for (const [name, list] of Object.entries(hits)) {
  const spots = [];
  for (const h of list) {
    const near = spots.find(s => s.level === h.level && Math.hypot(s.x - h.x, s.z - h.z) < 8);
    if (near) near.metres += h.metres;
    else spots.push({ ...h });
  }
  spots.sort((a, b) => b.metres - a.metres);
  console.log(`${name}: ${spots.length} places, ${spots.reduce((sum, s) => sum + s.metres, 0).toFixed(0)} m`);
  for (const s of spots.slice(0, +(process.argv[2] ?? 8))) console.log(`  ${s.metres.toFixed(1)} m at ${s.x.toFixed(0)},${s.z.toFixed(0)} level ${s.level}`);
}
