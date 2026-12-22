// Plan view of what the game draws around a point, kerbs and pavement of every level with their heights:
// [PLACE=campos-town] node plot-kerbs.cjs x z [radius] -> out/kerbs.png
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { buildSync } = require('esbuild');
const outfile = path.join(__dirname, 'out', 'town-plot.cjs');
buildSync({
  stdin: { contents: `
    export * from './src/app/services/places/campos-town/town-road';
    export * from './src/app/services/places/campos-town/town-pack';
    export * from './src/app/services/places/sao-paulo/level-seams';
    export * from './src/app/services/places/campos-town/town-grade';
    export * from './src/app/services/places/campos-town/town-world';
    export { drain } from './src/app/services/city/street-pacer';
    export { RAIL_OFFSET } from './src/app/services/places/real-road/real-road';`, resolveDir: path.resolve(__dirname, '../../..') },
  bundle: true, platform: 'node', outfile, logLevel: 'error', loader: { '.glsl': 'text' },
});
const { joinLevels, TownPack, TOWN_WIDTHS, onOtherLanes, openSeams, SeamBarriers, townRoad, TownGrade, TownWorld, drain, RAIL_OFFSET } = require(outfile);
const root = path.resolve(__dirname, '../../../public/assets/places', process.env.PLACE ?? 'sao-paulo', 'v1');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const tiles = manifest.tiles.map(({ i, j }) => JSON.parse(fs.readFileSync(path.join(root, `t_${i}_${j}.json`))));
const levels = [...new Set(Object.values(manifest.roads).map(r => r.level ?? 0))].filter(Boolean);
const layers = levels.map(level => new TownPack(manifest, tiles.map(t => ({ ...t })), TOWN_WIDTHS, level));
const ground = new TownPack(manifest, tiles);
joinLevels([ground, ...layers]);
const world = new TownWorld(ground, { x: 0, y: 0, z: 0 }, null, layers);
const [cx, cz, R = 60] = process.argv.slice(2).map(Number);
const S = 800 / (2 * R), px = x => ((x - cx + R) * S).toFixed(1), pz = z => ((z - cz + R) * S).toFixed(1);
const colors = { 0: '#222', 1: '#c0392b', 2: '#8e44ad', '-1': '#2471a3', '-2': '#117a65' };
const fills = { 0: '#c4c7cb', 1: '#f0b8b0', 2: '#d7c3e6', '-1': '#b5d3ea', '-2': '#b3dccf' };
const parts = [], over = [];
const packs = [ground, ...layers].sort((a, b) => a.level - b.level);
for (const pack of packs) {
  const others = packs.filter(p => p !== pack);
  const grade = pack === ground ? world.grade : new TownGrade(pack);
  for (let i = Math.round((cx - R) / 480); i <= Math.round((cx + R) / 480); i++) for (let j = Math.round((cz - R) / 360); j <= Math.round((cz + R) / 360); j++) {
    const tile = pack.tile(i, j);
    if (!tile || !pack.spans(tile).size) continue;
    const road = openSeams(pack, tile, drain(townRoad(pack, tile, new SeamBarriers(pack, others), undefined, grade)), onOtherLanes(pack, others));
    for (const k of road.spans) {
      const a = road.sections[k], b = road.sections[k + 1];
      if (Math.hypot(a.p.x - cx, a.p.z - cz) > 1.6 * R) continue;
      const tip = (s, r) => [s.p.x + s.tz * r, s.p.z - s.tx * r];
      const corners = [tip(a, -a.radius), tip(b, -b.radius), tip(b, b.radius), tip(a, a.radius)];
      parts.push(`<polygon points="${corners.map(([x, z]) => px(x) + ',' + pz(z)).join(' ')}" fill="${fills[pack.level]}"/>`);
      for (const side of [-1, 1]) {
        if (road.skipEdge(a, side)) continue;
        const [u, v] = [tip(a, side * (a.radius + RAIL_OFFSET)), tip(b, side * (b.radius + RAIL_OFFSET))];
        over.push(`<line x1="${px(u[0])}" y1="${pz(u[1])}" x2="${px(v[0])}" y2="${pz(v[1])}" stroke="${colors[pack.level]}" stroke-width="2"/>`);
      }
    }
    for (const s of pack.spans(tile)) over.push(`<line x1="${px(s.x)}" y1="${pz(s.z)}" x2="${px(s.x + s.dx)}" y2="${pz(s.z + s.dz)}" stroke="${colors[pack.level]}" stroke-opacity=".35" stroke-dasharray="4 3"/>`);
  }
}
for (let x = cx - R * 6 / 7; x < cx + R; x += R / 7) for (let z = cz - R * 6 / 7; z < cz + R; z += R / 7) {
  packs.filter(p => p.clearance(x, z, 1, false, 'any') < 0).reverse()
    .forEach((p, line) => over.push(`<text x="${px(x)}" y="${+pz(z) + line * 11}" font-size="11" font-family="sans-serif" fill="${colors[p.level]}">${p.drawnLevel(x, z, 0).toFixed(1)}</text>`));
}
parts.push(`<circle cx="400" cy="400" r="4" fill="none" stroke="#e67e22" stroke-width="2"/>`);
parts.push(`<text x="8" y="16" font-size="13" font-family="sans-serif">${cx},${cz} ±${R} m · black ground, red/purple bridges, blue/green tunnels</text>`);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><rect width="800" height="800" fill="#f4f1ea"/>${parts.join('')}${over.join('')}</svg>`;
const base = path.join(__dirname, 'out', process.env.NAME ?? 'kerbs');
fs.writeFileSync(base + '.svg', svg);
execFileSync('convert', [base + '.svg', base + '.png']);
console.log(base + '.png');
