// Street layout defects from the pack graph, ground level:
//   islet  a small kerbed island left between streets (graph face with little unpaved ground inside)
//   bulge  a street that widens for a short stretch and narrows again
//   dead   a dead end other than the portals
// node scan-layout.cjs [--json]   PLACE=campos-town for the reference.
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const outfile = path.join(__dirname, 'out', 'town-layout-scan.cjs');
buildSync({
  stdin: { contents: `export * from './src/app/services/places/campos-town/town-pack';`, resolveDir: path.resolve(__dirname, '../../..') },
  bundle: true, platform: 'node', outfile, logLevel: 'error', loader: { '.glsl': 'text' },
});
const { TownPack } = require(outfile);
const place = process.env.PLACE ?? 'sao-paulo';
const root = path.resolve(__dirname, '../../../public/assets/places', place, 'v1');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const tiles = manifest.tiles.map(({ i, j }) => JSON.parse(fs.readFileSync(path.join(root, `t_${i}_${j}.json`))));
const pack = new TownPack(manifest, tiles);
const ISLET_FACE = 4000, ISLET_MAX = Number(process.env.ISLET_MAX ?? 800), BULGE_M = Number(process.env.BULGE_M ?? 120);
const THROUGH_COS = Math.cos(Math.PI / 6);
const found = [];

const pos = new Map();
const end = (s, node) => node === s.a ? [s.x, s.z] : [s.x + s.dx, s.z + s.dz];
const radiusAt = (s, node) => node === s.a ? s.radius : s.endRadius;
for (const [node, arms] of pack.connections) pos.set(node, end(arms[0], node));
const other = (s, node) => s.a === node ? s.b : s.a;
const heading = (s, node) => { const [x, z] = pos.get(node), [x2, z2] = pos.get(other(s, node)); return Math.atan2(z2 - z, x2 - x); };

// Faces: walk each directed span, turning to the next arm clockwise at every node.
const sorted = new Map();
for (const [node, arms] of pack.connections) sorted.set(node, arms.map(s => ({ s, angle: heading(s, node) })).sort((a, b) => a.angle - b.angle));
const used = new Set();
for (const [start, arms] of pack.connections) for (const first of arms) {
  const key0 = `${first.way}:${first.a}:${first.b}:${start}`;
  if (used.has(key0) || first.road.junction === 'roundabout') continue;
  const ring = [];
  let node = start, span = first, ok = true;
  for (let guard = 0; guard < 200; guard++) {
    const key = `${span.way}:${span.a}:${span.b}:${node}`;
    if (used.has(key)) { ok = key === key0 && ring.length > 2; break; }
    used.add(key);
    ring.push({ node, span });
    const next = other(span, node);
    const around = sorted.get(next);
    if (!around || around.length < 2) { ok = false; break; }
    const k = around.findIndex(e => e.s === span);
    span = around[(k - 1 + around.length) % around.length].s;
    node = next;
  }
  if (!ok) continue;
  let area = 0;
  for (let k = 0; k < ring.length; k++) {
    const [x1, z1] = pos.get(ring[k].node), [x2, z2] = pos.get(ring[(k + 1) % ring.length].node);
    area += x1 * z2 - x2 * z1;
  }
  area /= 2;
  if (area <= 0 || area > ISLET_FACE) continue;
  if (ring.some(r => r.span.road.junction === 'roundabout' || r.span.road.level)) continue;
  const xs = ring.map(r => pos.get(r.node)[0]), zs = ring.map(r => pos.get(r.node)[1]);
  const inside = (x, z) => {
    let c = false;
    for (let k = 0, m = ring.length - 1; k < ring.length; m = k++) {
      if ((zs[k] > z) !== (zs[m] > z) && x < (xs[m] - xs[k]) * (z - zs[k]) / (zs[m] - zs[k]) + xs[k]) c = !c;
    }
    return c;
  };
  let island = 0, sx = 0, sz = 0;
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += .5) for (let z = Math.min(...zs); z <= Math.max(...zs); z += .5) {
    if (!inside(x, z) || pack.clearance(x, z) <= 0) continue;
    island += .25; sx += x; sz += z;
  }
  if (island <= 0 || island > ISLET_MAX) continue;
  found.push({ kind: 'islet', x: +(sx / island * .25).toFixed(1), z: +(sz / island * .25).toFixed(1), score: +island.toFixed(1), sides: ring.length, corners: ring.filter(r => pack.connections.get(r.node).length > 2).length, names: [...new Set(ring.map(r => r.span.road.name ?? r.span.way))].slice(0, 4) });
}

// Streets as straightest continuations through every node.
const through = (s, node) => {
  const arms = pack.connections.get(node);
  if (!arms || arms.length < 2) return null;
  const h = heading(s, node);
  let best = null, cos = THROUGH_COS;
  for (const o of arms) {
    if (o === s) continue;
    const c = -Math.cos(heading(o, node) - h);
    if (c > cos) { cos = c; best = o; }
  }
  return best;
};
const visited = new Set();
for (const spans of pack.connections.values()) for (const seed of spans) {
  if (visited.has(seed) || seed.road.level) continue;
  // Back up to the start of the street, then walk it forward.
  let s = seed, node = seed.a;
  for (let guard = 0; guard < 5000; guard++) { const p = through(s, node); if (!p || p === seed || p.road.level) break; node = other(p, node); s = p; }
  const run = [];
  let from = other(s, node) === node ? s.b : node;
  from = node;
  for (let guard = 0; guard < 5000 && s && !visited.has(s); guard++) {
    visited.add(s);
    const to = other(s, from);
    run.push({ s, from, to, width: Math.max(radiusAt(s, from), radiusAt(s, to)), len: 1 / Math.sqrt(s.invLengthSq) });
    const n = through(s, to);
    if (!n || n.road.level) break;
    from = to; s = n;
  }
  // Group equal widths, then flag a group wider than both neighbours and short.
  const groups = [];
  for (const r of run) {
    const g = groups.at(-1);
    if (g && Math.abs(g.width - r.width) < .5) { g.len += r.len; g.items.push(r); } else groups.push({ width: r.width, len: r.len, items: [r] });
  }
  for (let k = 1; k + 1 < groups.length; k++) {
    const g = groups[k];
    const step = Math.min(g.width - groups[k - 1].width, g.width - groups[k + 1].width);
    if (step < 2 || g.len > BULGE_M) continue;
    const mid = g.items[Math.floor(g.items.length / 2)];
    const [x, z] = pos.get(mid.from);
    found.push({ kind: 'bulge', x: +x.toFixed(1), z: +z.toFixed(1), score: +step.toFixed(1), len: +g.len.toFixed(0), name: mid.s.road.name ?? mid.s.way });
  }
}

for (const [node, arms] of pack.connections) {
  if (arms.length !== 1 || node <= 1) continue;
  const [x, z] = pos.get(node);
  found.push({ kind: 'dead', x: +x.toFixed(1), z: +z.toFixed(1), score: +arms[0].radius.toFixed(1), name: arms[0].road.name ?? arms[0].way });
}

const counts = {};
for (const f of found) counts[f.kind] = (counts[f.kind] ?? 0) + 1;
found.sort((a, b) => a.kind.localeCompare(b.kind) || b.score - a.score);
fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'out', `${place}-layout.json`), JSON.stringify(found));
console.log('layout', JSON.stringify(counts));
if (process.argv.includes('--json')) for (const f of found) console.log(JSON.stringify(f));
