// How far the asphalt bends away from its road's own height to meet another road, and the step where a road changes level.
// Judge every change of heights or levels by both: node scan-twist.cjs [rows]   PLACE=campos-town for the reference.
const fs = require('node:fs'), path = require('node:path');
const { buildSync } = require('esbuild');
const repo = path.resolve(__dirname, '../../..'), outfile = path.join(__dirname, 'out', 'town-twist.cjs');
buildSync({
  stdin: {
    contents: `
      export * from './src/app/services/places/campos-town/town-pack';
      export * from './src/app/services/places/campos-town/town-grade';
    `,
    resolveDir: repo,
  },
  bundle: true, platform: 'node', outfile, logLevel: 'error',
});
const { joinLevels, TownGrade, TownPack, TOWN_WIDTHS } = require(outfile);
const root = path.join(repo, 'public/assets/places', process.env.PLACE ?? 'sao-paulo', 'v1');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const tiles = manifest.tiles.map(({ i, j }) => JSON.parse(fs.readFileSync(path.join(root, `t_${i}_${j}.json`))));
const levels = [...new Set(Object.values(manifest.roads).map(road => road.level ?? 0))].filter(Boolean).sort();
const packs = [new TownPack(manifest, tiles), ...levels.map(level => new TownPack(manifest, tiles.map(tile => ({ ...tile })), TOWN_WIDTHS, level))];
joinLevels(packs);
const grades = new Map(packs.map(pack => [pack, new TownGrade(pack)]));
const rows = Number(process.argv[2] ?? 12), ACROSS = [-.95, -.6, -.3, 0, .3, .6, .95], APART = 60;

function spot(s, t, widest = Infinity) {
  const length = Math.hypot(s.dx, s.dz), r = Math.min(widest, s.radius + t * (s.endRadius - s.radius));
  return { x: s.x + t * s.dx, y: s.y + t * s.dy, z: s.z + t * s.dz, nx: s.dz / length * r, nz: -s.dx / length * r };
}

function show(title, found) {
  const shown = [];
  console.log(title);
  for (const f of found.sort((a, b) => b.off - a.off)) {
    if (shown.length >= rows) break;
    if (shown.some(s => Math.hypot(s.x - f.x, s.z - f.z) < APART)) continue;
    shown.push(f);
    console.log(`  ${f.off.toFixed(1)} m at ${f.x.toFixed(0)},${f.z.toFixed(0)} y ${f.y.toFixed(1)} level ${f.level} ${f.name}`);
  }
}

const twisted = [], total = {};
for (const pack of packs) {
  const grade = grades.get(pack), spans = new Set(manifest.tiles.flatMap(({ i, j }) => [...pack.spans(pack.tile(i, j))]));
  for (const s of spans) {
    const length = Math.hypot(s.dx, s.dz), steps = Math.max(1, Math.round(length / 5));
    for (let k = 0; k < steps; k++) {
      const at = spot(s, (k + .5) / steps), off = Math.max(...ACROSS.map(f => Math.abs(grade.at(at.x + at.nx * f, at.z + at.nz * f, at.y) - at.y)));
      for (const limit of [.6, 1, 2, 3]) if (off > limit) total[limit] = (total[limit] ?? 0) + length / steps;
      if (off > 1) twisted.push({ ...at, off, level: pack.level, name: s.road.name ?? '-' });
    }
  }
}

const steps = [];
for (const pack of packs) for (const [node, others] of pack.joints) {
  const s = pack.connections.get(node)[0];
  for (const o of others) {
    const level = o.road.level ?? 0;
    if (level < pack.level) continue;
    const at = spot(s, s.a === node ? 0 : 1, o.a === node ? o.radius : o.endRadius);
    const other = grades.get(packs.find(p => p.level === level));
    const off = Math.max(...ACROSS.map(f => Math.abs(grades.get(pack).at(at.x + at.nx * f, at.z + at.nz * f, at.y) - other.at(at.x + at.nx * f, at.z + at.nz * f, at.y))));
    steps.push({ ...at, off, level: `${pack.level}/${level}`, name: s.road.name ?? '-' });
  }
}
show(`asphalt bent off its road: ${Object.entries(total).sort((a, b) => a[0] - b[0]).map(([limit, m]) => `${(m / 1000).toFixed(2)} km over ${limit} m`).join(', ')}`, twisted);
show(`${steps.length} level changes, ${steps.filter(s => s.off > .25).length} with a step over 0.25 m`, steps);
