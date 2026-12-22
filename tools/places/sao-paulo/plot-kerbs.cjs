// Plan view of kerbs, centrelines and junction nodes around a point: [PLACE=campos-town] node plot-kerbs.cjs x z [radius] -> out/kerbs.png
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { buildSync } = require('esbuild');
const outfile = path.join(__dirname, 'out', 'town-plot.cjs');
buildSync({
  stdin: { contents: `
    export * from './src/app/services/places/campos-town/town-road';
    export * from './src/app/services/places/campos-town/town-pack';
    export * from './src/app/services/places/campos-town/town-walls';
    export * from './src/app/services/places/campos-town/town-grade';
    export * from './src/app/services/places/campos-town/town-world';
    export { drain } from './src/app/services/city/street-pacer';
    export { RAIL_OFFSET } from './src/app/services/places/real-road/real-road';`, resolveDir: path.resolve(__dirname, '../../..') },
  bundle: true, platform: 'node', outfile, logLevel: 'error', loader: { '.glsl': 'text' },
});
const { joinLevels, TownPack, TOWN_WIDTHS, TownBarriers, townRoad, TownGrade, TownWorld, drain, RAIL_OFFSET } = require(outfile);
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
const parts = [];
for (const pack of [ground, ...layers]) {
  const grade = pack === ground ? world.grade : new TownGrade(pack);
  for (let i = Math.round((cx - R) / 480); i <= Math.round((cx + R) / 480); i++) for (let j = Math.round((cz - R) / 360); j <= Math.round((cz + R) / 360); j++) {
    const tile = pack.tile(i, j);
    if (!tile || !pack.spans(tile).size) continue;
    const road = drain(townRoad(pack, tile, new TownBarriers(), undefined, grade));
    for (const k of road.spans) {
      const a = road.sections[k], b = road.sections[k + 1];
      for (const side of [-1, 1]) {
        if (road.skipEdge(a, side)) continue;
        const tip = s => { const r = side * (s.radius + RAIL_OFFSET); return [s.p.x + s.tz * r, s.p.z - s.tx * r]; };
        const [u, v] = [tip(a), tip(b)];
        parts.push(`<line x1="${px(u[0])}" y1="${pz(u[1])}" x2="${px(v[0])}" y2="${pz(v[1])}" stroke="${colors[pack.level]}" stroke-width="2"/>`);
      }
    }
    for (const s of pack.spans(tile)) parts.push(`<line x1="${px(s.x)}" y1="${pz(s.z)}" x2="${px(s.x + s.dx)}" y2="${pz(s.z + s.dz)}" stroke="${colors[pack.level]}" stroke-opacity=".35" stroke-dasharray="4 3"/>`);
  }
}
parts.push(`<circle cx="400" cy="400" r="4" fill="none" stroke="#e67e22" stroke-width="2"/>`);
parts.push(`<text x="8" y="16" font-size="13" font-family="sans-serif">${cx},${cz} ±${R} m · black ground, red/purple bridges, blue/green tunnels</text>`);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><rect width="800" height="800" fill="#f4f1ea"/>${parts.join('')}</svg>`;
const base = path.join(__dirname, 'out', process.env.NAME ?? 'kerbs');
fs.writeFileSync(base + '.svg', svg);
execFileSync('convert', [base + '.svg', base + '.png']);
console.log(base + '.png');
