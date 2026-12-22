const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const out = path.join(__dirname, 'out');
fs.mkdirSync(out, { recursive: true });
// SHARD=k/n scans one part and writes sp-kinks-k.json, so that parts can run at the same time.
const [shard, shards] = (process.env.SHARD ?? '0/1').split('/').map(Number), part = shards > 1 ? `-${shard}` : '';
const outfile = path.join(out, `sp-scan-kinks${part}.cjs`);
buildSync({
  stdin: {
    contents: `
      export * from './src/app/services/places/campos-town/town-world';
      export * from './src/app/services/places/campos-town/town-walls';
      export * from './src/app/services/places/campos-town/town-road';
      export * from './src/app/services/places/campos-town/town-pack';
      export * from './src/app/services/places/campos-town/town-grade';
      export { drain } from './src/app/services/city/street-pacer';
      export { RAIL_OFFSET } from './src/app/services/places/real-road/real-road';
    `,
    resolveDir: path.resolve(__dirname, '../../..'),
  },
  bundle: true, platform: 'node', outfile, logLevel: 'error', loader: { '.glsl': 'text' },
});
const { joinLevels, TownWorld, TownPack, TownBarriers, TownGrade, TOWN_WIDTHS, townRoad, drain, RAIL_OFFSET } = require(outfile);
const root = path.resolve(__dirname, '../../../public/assets/places/sao-paulo/v1');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const packTiles = manifest.tiles.map(({ i, j }) => JSON.parse(fs.readFileSync(path.join(root, `t_${i}_${j}.json`))));
const levels = [...new Set(Object.values(manifest.roads).map(r => r.level ?? 0))].filter(Boolean);
const layers = levels.map(level => new TownPack(manifest, packTiles.map(t => ({ ...t })), TOWN_WIDTHS, level));
const ground = new TownPack(manifest, packTiles);
joinLevels([ground, ...layers]);
const world = new TownWorld(ground, { x: 0, y: 0, z: 0 }, null, layers);
// AREA=x,z scans only the tiles around a point.
const AREA = process.env.AREA?.split(',').map(Number);
const jobs = [ground, ...layers].flatMap(pack => {
  const grade = pack === ground ? world.grade : new TownGrade(pack);
  return manifest.tiles.map(({ i, j }) => ({ pack, tile: pack.tile(i, j), grade })).filter(job => job.pack.spans(job.tile).size)
    .filter(({ tile }) => !AREA || Math.hypot(tile.minX + 240 - AREA[0], tile.minZ + 180 - AREA[1]) < 400);
}).filter((_, k) => k % shards === shard);

// Kerb top edge, as drawn by road-mesh, for every visible side of every strip.
const found = [], sharp = [];
const SHARP = Number(process.env.SHARP ?? 3);
const WINDOW = 4, DENT = Number(process.env.DENT ?? .08);
// A wave: the kerb bends one way and back within a few metres, both tighter than WAVE_R.
const WAVE_R = Number(process.env.WAVE_R ?? 14), WAVE_SPAN = 6, WAVE_GAP = 10;
let joints = 0;
const inside = (tile, [x, z]) => x >= tile.minX && x < tile.minX + 480 && z >= tile.minZ && z < tile.minZ + 360;
const heading = s => Math.atan2(s.v[1] - s.u[1], s.v[0] - s.u[0]);
const turnOf = (p, s) => { let d = heading(s) - heading(p); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d * 180 / Math.PI; };
for (const { pack, tile, grade } of jobs) {
  const road = drain(townRoad(pack, tile, new TownBarriers(), undefined, grade));
  const next = new Map(), prev = new Map(), all = [];
  const key = ([x, z]) => Math.round(x * 100) + ',' + Math.round(z * 100);
  for (const i of road.spans) {
    const a = road.sections[i], b = road.sections[i + 1];
    for (const side of [-1, 1]) {
      if (road.skipEdge(a, side)) continue;
      const tip = s => { const r = side * (s.radius + RAIL_OFFSET); return [s.p.x + s.tz * r, s.p.z - s.tx * r]; };
      const [u, v] = side > 0 ? [tip(a), tip(b)] : [tip(b), tip(a)];
      const seg = { u, v, len: Math.hypot(v[0] - u[0], v[1] - u[1]) };
      if (seg.len < 1e-3) continue;
      all.push(seg);
      next.set(key(u), seg);
      prev.set(key(v), seg);
    }
  }
  // Walk each kerb chain and measure how far it strays from its own 3 m moving average.
  const seen = new Set();
  for (const first of all) {
    if (seen.has(first) || (prev.has(key(first.u)) && !seen.has(prev.get(key(first.u))) && prev.get(key(first.u)) !== first)) {
      if (seen.has(first)) continue;
      let head = first, guard = 0;
      while (prev.has(key(head.u)) && prev.get(key(head.u)) !== first && !seen.has(prev.get(key(head.u))) && guard++ < 1e5) head = prev.get(key(head.u));
      if (head !== first) continue;
    }
    const pts = [first.u];
    for (let s = first; s && !seen.has(s); s = next.get(key(s.v))) { seen.add(s); pts.push(s.v); }
    const acc = [0];
    for (let i = 1; i < pts.length; i++) acc.push(acc[i-1] + Math.hypot(pts[i][0]-pts[i-1][0], pts[i][1]-pts[i-1][1]));
    let lo = 0, hi = 0, worst = 0, at;
    for (let i = 1; i < pts.length - 1; i++) {
      if (acc[i] < WINDOW || acc[pts.length-1] - acc[i] < WINDOW) continue;
      while (acc[lo] < acc[i] - WINDOW) lo++;
      while (hi < pts.length - 1 && acc[hi+1] <= acc[i] + WINDOW) hi++;
      const a = pts[lo], b = pts[hi];
      const dx = b[0]-a[0], dz = b[1]-a[1], l = Math.hypot(dx,dz);
      if (l < WINDOW) continue;
      // Distance from the chord, minus the sagitta a smooth arc through the ends would have.
      let ax = 0, az = 0;
      for (let k = lo; k <= hi; k++) { ax += pts[k][0]; az += pts[k][1]; }
      const off = ((pts[i][0]-a[0])*dz - (pts[i][1]-a[1])*dx) / l;
      const mid = (lo + hi) / 2;
      const lin = ((pts[Math.floor(mid)][0]-a[0])*dz - (pts[Math.floor(mid)][1]-a[1])*dx) / l;
      const ref = ((pts[lo+1]?.[0]-a[0])*dz - (pts[lo+1]?.[1]-a[1])*dx) / l;
      const quad = 4 * ((acc[i]-acc[lo])/(acc[hi]-acc[lo])) * (1 - (acc[i]-acc[lo])/(acc[hi]-acc[lo]));
      let sag = 0, wsum = 0;
      for (let k = lo + 1; k < hi; k++) {
        const t = (acc[k]-acc[lo])/(acc[hi]-acc[lo]), q = 4*t*(1-t);
        sag += q * ((pts[k][0]-a[0])*dz - (pts[k][1]-a[1])*dx) / l; wsum += q*q;
      }
      const fit = wsum ? sag / wsum * quad : 0;
      const dev = Math.abs(off - fit);
      if (dev > worst) { worst = dev; at = pts[i]; }
    }
    // Turns on a 0.5 m resample, so millimetre segments do not read as creases.
    const res = [];
    for (let i = 0, k = 0; ; i += .5) {
      if (i > acc[pts.length - 1]) break;
      while (k < pts.length - 2 && acc[k + 1] < i) k++;
      const f = (i - acc[k]) / Math.max(1e-9, acc[k + 1] - acc[k]);
      res.push([pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f]);
    }
    const turns = [];
    for (let k = 1; k < res.length - 1; k++) {
      let d = Math.atan2(res[k+1][1]-res[k][1], res[k+1][0]-res[k][0]) - Math.atan2(res[k][1]-res[k-1][1], res[k][0]-res[k-1][0]);
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      turns.push(d * 180 / Math.PI);
    }
    for (let k = 1; k < turns.length - 1; k++) {
      const at = res[k + 1];
      if (!inside(tile, at)) continue;
      const t0 = turns[k], t1 = turns[k + 1];
      if (Math.abs(t0) > 4 && Math.abs(t1) > 4 && Math.sign(t0) !== Math.sign(t1)) found.push({ kind: 'wiggle', tile: `${tile.i},${tile.j}${pack.level ? '@' + pack.level : ''}`, x: +at[0].toFixed(1), z: +at[1].toFixed(1), score: +Math.min(Math.abs(t0), Math.abs(t1)).toFixed(1) });
      if (Math.abs(t0) - Math.max(Math.abs(turns[k - 1]), Math.abs(t1)) > 5 && Math.abs(t0) <= 3 * Math.max(Math.abs(turns[k - 1]), Math.abs(t1), 1)) found.push({ kind: 'joint', tile: `${tile.i},${tile.j}${pack.level ? '@' + pack.level : ''}`, x: +at[0].toFixed(1), z: +at[1].toFixed(1), score: +Math.abs(t0).toFixed(1) });
      if (Math.abs(t0) > 8 && Math.abs(t0) > 3 * Math.max(Math.abs(turns[k - 1]), Math.abs(t1), 1)) found.push({ kind: 'corner', tile: `${tile.i},${tile.j}${pack.level ? '@' + pack.level : ''}`, x: +at[0].toFixed(1), z: +at[1].toFixed(1), score: +Math.abs(t0).toFixed(1) });
    }
    const bendAt = k => {
      const [ax,az] = res[k - WAVE_SPAN], [bx,bz] = res[k], [cx,cz] = res[k + WAVE_SPAN];
      const cross = (bx-ax)*(cz-az) - (bz-az)*(cx-ax);
      return 2 * cross / (Math.hypot(bx-ax,bz-az)*Math.hypot(cx-bx,cz-bz)*Math.hypot(cx-ax,cz-az) || 1e9);
    };
    const bends = res.map((_, k) => k >= WAVE_SPAN && k < res.length - WAVE_SPAN ? bendAt(k) : 0);
    for (let k = 0, last = -Infinity; k < bends.length; k++) {
      if (Math.abs(bends[k]) < 1 / WAVE_R || k - last < WAVE_GAP * 2) continue;
      for (let j = k + 2 * WAVE_SPAN / 2; j < Math.min(bends.length, k + WAVE_GAP * 2); j++) {
        if (bends[j] * Math.sign(bends[k]) > -1 / WAVE_R) continue;
        const at = res[Math.round((k + j) / 2)];
        if (inside(tile, at)) found.push({ kind: 'wave', tile: `${tile.i},${tile.j}${pack.level ? '@' + pack.level : ''}`, x: +at[0].toFixed(1), z: +at[1].toFixed(1), score: +Math.min(1 / Math.abs(bends[k]), 1 / Math.abs(bends[j])).toFixed(1) });
        last = k;
        break;
      }
    }
    // Kerb radius of curvature from points one metre apart along the chain.
    let j0 = 0, j2 = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      while (acc[j0+1] !== undefined && acc[j0+1] <= acc[i] - 1) j0++;
      while (j2 < pts.length - 1 && acc[j2] < acc[i] + 1) j2++;
      if (acc[i] - acc[j0] < .9 || acc[j2] - acc[i] < .9) continue;
      const [ax,az] = pts[j0], [bx,bz] = pts[i], [cx,cz] = pts[j2];
      const cross = (bx-ax)*(cz-az) - (bz-az)*(cx-ax);
      const r = Math.hypot(bx-ax,bz-az)*Math.hypot(cx-bx,cz-bz)*Math.hypot(cx-ax,cz-az) / (2*Math.abs(cross) || 1e-9);
      if (r < SHARP && inside(tile, pts[i])) sharp.push({ tile: `${tile.i},${tile.j}${pack.level ? '@' + pack.level : ''}`, x: +bx.toFixed(1), z: +bz.toFixed(1), r: +r.toFixed(2), convex: cross < 0 });
    }
    if (worst > DENT && inside(tile, at)) found.push({ kind: 'dent', tile: `${tile.i},${tile.j}${pack.level ? '@' + pack.level : ''}`, x: +at[0].toFixed(1), z: +at[1].toFixed(1), score: +worst.toFixed(2) });
  }
  const loose = all.filter(s => !prev.has(key(s.u)));
  for (const s of all) {
    if (next.has(key(s.v)) || !inside(tile, s.v)) continue;
    let best = Infinity, match;
    for (const o of loose) {
      if (o === s) continue;
      const d = Math.hypot(o.u[0] - s.v[0], o.u[1] - s.v[1]);
      if (d < best) { best = d; match = o; }
    }
    if (best > .015 && best < 2.5) {
      const turn = Math.abs(turnOf(s, match));
      // Two kerbs meeting head on with no nose between them leave a needle of sidewalk.
      if (turn > 120) found.push({ kind: 'needle', tile: `${tile.i},${tile.j}${pack.level ? '@' + pack.level : ''}`, x: +s.v[0].toFixed(1), z: +s.v[1].toFixed(1), score: +best.toFixed(2), turn: +turn.toFixed(1) });
      if (turn < 30) found.push({ kind: 'step', tile: `${tile.i},${tile.j}${pack.level ? '@' + pack.level : ''}`, x: +s.v[0].toFixed(1), z: +s.v[1].toFixed(1), score: +best.toFixed(2), turn: +turn.toFixed(1) });
    }
  }
}
const clusters = [];
sharp.sort((a,b) => a.r - b.r);
for (const s of sharp) {
  const c = clusters.find(c => Math.hypot(c.x - s.x, c.z - s.z) < 6);
  if (c) c.n++; else clusters.push({ ...s, n: 1 });
}
for (const c of clusters) found.push({ kind: 'sharp', tile: c.tile, x: c.x, z: c.z, score: +(1 / c.r).toFixed(2), r: c.r, convex: c.convex });
const kinds = {};
for (const f of found) kinds[f.kind] = (kinds[f.kind] ?? 0) + 1;
console.log(`joints ${joints}`, JSON.stringify(kinds));
found.sort((a, b) => b.score - a.score);
if (process.argv.includes('--json')) fs.writeFileSync(path.join(out, `sp-kinks${part}.json`), JSON.stringify(found));
for (const k of found.slice(0, Number(process.argv[2] ?? 40))) console.log(JSON.stringify(k));
