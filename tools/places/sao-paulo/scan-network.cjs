// Network defects the kerb and layout scans miss, over every level:
//   xcross    two streets of one level cross with no shared node (no junction, kerbs through lanes)
//   lowcross  two levels cross with under 4.5 m between them
//   dup       two unconnected streets of one level run on top of each other
//   hang      a bridge or tunnel ends with nothing to drive onto
//   step      streets meeting at a node at different heights
//   steep     a span over 14% grade;  vkink: grade jumps over 8% across a plain node
//   zigzag    the centre line turns one way and back within a short run
//   gap       a dead end stopping just short of another street
//   trap      one-way streets you can enter and never leave, or never enter
//   tight     two junctions closer than 12 m, or two arms leaving a node under 15° apart
//   water     a ground street crossing a river or stream with no bridge
//   tube      a tunnel above its own ground, or a bridge with the ground through its deck
// node scan-network.cjs [--json]   PLACE=campos-town for the reference.
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const outfile = path.join(__dirname, 'out', 'town-network-scan.cjs');
buildSync({
  stdin: { contents: `export * from './src/app/services/places/campos-town/town-pack';`, resolveDir: path.resolve(__dirname, '../../..') },
  bundle: true, platform: 'node', outfile, logLevel: 'error', loader: { '.glsl': 'text' },
});
const { TownPack, TOWN_WIDTHS } = require(outfile);
const place = process.env.PLACE ?? 'sao-paulo';
const root = path.resolve(__dirname, '../../../public/assets/places', place, 'v1');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const tiles = manifest.tiles.map(({ i, j }) => JSON.parse(fs.readFileSync(path.join(root, `t_${i}_${j}.json`))));
const levels = [...new Set(Object.values(manifest.roads).map(r => r.level ?? 0))].sort((a, b) => a - b);
const packs = new Map(levels.map(l => [l, l ? new TownPack(manifest, tiles.map(t => ({ ...t })), TOWN_WIDTHS, l) : new TownPack(manifest, tiles)]));
const ground = packs.get(0);
const portals = new Set((manifest.access ?? []).map(a => a.node));
const found = [];
const add = (kind, x, z, score, extra = {}) => found.push({ kind, x: +x.toFixed(1), z: +z.toFixed(1), score: +score.toFixed(2), ...extra });
const nameOf = s => s.road.name ?? `way ${s.way}`;

const spans = [];
const seen = new Set();
for (const [level, pack] of packs) for (const arms of pack.connections.values()) for (const s of arms) {
  if (seen.has(s)) continue;
  seen.add(s);
  s.level = level;
  s.len = Math.hypot(s.dx, s.dz);
  spans.push(s);
}
const nodes = new Map();
for (const s of spans) for (const [n, x, y, z] of [[s.a, s.x, s.y, s.z], [s.b, s.x + s.dx, s.y + s.dy, s.z + s.dz]]) {
  const e = nodes.get(n) ?? { x, z, ys: [], arms: [] };
  e.ys.push(y); e.arms.push(s);
  nodes.set(n, e);
}
const CELL = 40;
const grid = new Map();
for (const s of spans) {
  const pad = Math.max(s.radius, s.endRadius);
  for (let i = Math.floor((Math.min(s.x, s.x + s.dx) - pad) / CELL); i <= (Math.max(s.x, s.x + s.dx) + pad) / CELL; i++)
    for (let j = Math.floor((Math.min(s.z, s.z + s.dz) - pad) / CELL); j <= (Math.max(s.z, s.z + s.dz) + pad) / CELL; j++) {
      const k = `${i},${j}`;
      let b = grid.get(k); if (!b) grid.set(k, b = []); b.push(s);
    }
}
const near = (x, z, r) => {
  const out = new Set();
  for (let i = Math.floor((x - r) / CELL); i <= (x + r) / CELL; i++) for (let j = Math.floor((z - r) / CELL); j <= (z + r) / CELL; j++) for (const s of grid.get(`${i},${j}`) ?? []) out.add(s);
  return out;
};
const project = (s, x, z) => {
  const t = Math.max(0, Math.min(1, ((x - s.x) * s.dx + (z - s.z) * s.dz) * s.invLengthSq));
  return { t, d: Math.hypot(s.x + t * s.dx - x, s.z + t * s.dz - z), y: s.y + t * s.dy, r: s.radius + (s.endRadius - s.radius) * t };
};
const shares = (s, o) => s.a === o.a || s.a === o.b || s.b === o.a || s.b === o.b;
// Spans joined through one plain node (degree 2) count as the same street for overlap tests.
const linked = (s, o) => {
  if (shares(s, o)) return true;
  for (const n of [s.a, s.b]) for (const m of [o.a, o.b]) {
    const e = nodes.get(n);
    if (e.arms.length === 2 && e.arms.some(a => a !== s && (a.a === m || a.b === m))) return true;
  }
  return false;
};
const clusters = new Map();
const once = (kind, x, z, cell) => {
  const k = `${kind}:${Math.round(x / cell)},${Math.round(z / cell)}`;
  if (clusters.has(k)) return false;
  clusters.set(k, true);
  return true;
};

// Crossings and duplicates.
const pairs = new Set();
const dupLen = new Map();
for (const s of spans) for (const o of near(s.x + s.dx / 2, s.z + s.dz / 2, s.len / 2 + 30)) {
  if (o === s || shares(s, o)) continue;
  const first = s.way < o.way || (s.way === o.way && s.a < o.a);
  const den = s.dx * o.dz - s.dz * o.dx;
  if (Math.abs(den) > 1e-6) {
    const t = ((o.x - s.x) * o.dz - (o.z - s.z) * o.dx) / den, u = ((o.x - s.x) * s.dz - (o.z - s.z) * s.dx) / den;
    if (t > 0 && t < 1 && u > 0 && u < 1) {
      const x = s.x + t * s.dx, z = s.z + t * s.dz, dy = Math.abs(s.y + t * s.dy - (o.y + u * o.dy));
      const pk = [s, o].map(v => `${v.way}:${v.a}`).sort().join('|');
      if (!pairs.has(pk) && !linked(s, o)) {
        pairs.add(pk);
        const angle = Math.acos(Math.min(1, Math.abs(s.dx * o.dx + s.dz * o.dz) / (s.len * o.len))) * 180 / Math.PI;
        const endGap = Math.min(...[s, o].flatMap(v => [Math.hypot(v.x - x, v.z - z), Math.hypot(v.x + v.dx - x, v.z + v.dz - z)]));
        // Crossings within a pavement width of a node are junction approximations, not missing junctions.
        if (s.level === o.level && dy < 4.5 && angle > 12 && endGap > Math.max(s.radius, o.radius) && once('xcross', x, z, 15))
          add('xcross', x, z, dy, { level: s.level, angle: Math.round(angle), endGap: +endGap.toFixed(1), names: [nameOf(s), nameOf(o)], ways: [s.way, o.way], layers: [s.road.layer ?? null, o.road.layer ?? null] });
        if (s.level !== o.level && dy < 4.5 && once('lowcross', x, z, 15))
          add('lowcross', x, z, dy, { levels: [s.level, o.level], names: [nameOf(s), nameOf(o)] });
      }
    }
  }
  if (!first || s.level !== o.level || linked(s, o)) continue;
  const cos = (s.dx * o.dx + s.dz * o.dz) / (s.len * o.len);
  if (Math.abs(cos) < Math.cos(20 * Math.PI / 180)) continue;
  for (let k = 1; k < 4; k++) {
    const x = s.x + s.dx * k / 4, z = s.z + s.dz * k / 4, y = s.y + s.dy * k / 4;
    const p = project(o, x, z);
    if (p.t <= 0 || p.t >= 1 || p.d >= Math.max(s.radius, p.r) || Math.abs(p.y - y) > 2) continue;
    const opposite = cos < 0 && s.road.oneWay && o.road.oneWay;
    const dk = [s.way, o.way].sort().join('|');
    const d = dupLen.get(dk) ?? { len: 0, x, z, names: [nameOf(s), nameOf(o)], opposite, gap: p.d, sum: s.radius + p.r };
    d.len += s.len / 4;
    dupLen.set(dk, d);
  }
}
for (const d of dupLen.values()) if (d.len >= 15) add('dup', d.x, d.z, d.len, { names: d.names, opposite: d.opposite, gap: +d.gap.toFixed(1) });

// Node heights, structure ends, grade.
for (const [n, e] of nodes) {
  const lo = Math.min(...e.ys), hi = Math.max(...e.ys);
  if (hi - lo > .3) add('step', e.x, e.z, hi - lo, { node: n, names: [...new Set(e.arms.map(nameOf))].slice(0, 3) });
  if (e.arms.length === 1 && !portals.has(n)) {
    const s = e.arms[0], y = e.ys[0];
    if (s.level) add('hang', e.x, e.z, Math.abs(y - ground.streetLevel(e.x, e.z)), { level: s.level, name: nameOf(s), node: n });
    else {
      let best = null;
      for (const o of near(e.x, e.z, 30)) {
        if (o === s || linked(s, o)) continue;
        const p = project(o, e.x, e.z), gap = p.d - p.r - (n === s.a ? s.radius : s.endRadius);
        if (Math.abs(p.y - y) < 2 && gap < 10 && (!best || gap < best.gap)) best = { gap, name: nameOf(o) };
      }
      if (best) add('gap', e.x, e.z, best.gap, { name: nameOf(s), to: best.name, node: n });
    }
  }
  if (e.arms.length === 2) {
    const [s, o] = e.arms;
    const g = v => v.dy / v.len * (v.b === n ? 1 : -1);
    const jump = Math.abs(g(s) + g(o));
    if (jump > .08 && s.len > 3 && o.len > 3) add('vkink', e.x, e.z, jump, { name: nameOf(s), node: n });
    const head = v => v.a === n ? [v.dx / v.len, v.dz / v.len] : [-v.dx / v.len, -v.dz / v.len];
    const [h1, h2] = [head(s), head(o)];
    e.turn = Math.PI - Math.acos(Math.max(-1, Math.min(1, h1[0] * h2[0] + h1[1] * h2[1])));
    e.side = Math.sign(h1[0] * h2[1] - h1[1] * h2[0]);
  }
  if (e.arms.length > 2) {
    const heads = e.arms.map(v => v.a === n ? Math.atan2(v.dz, v.dx) : Math.atan2(-v.dz, -v.dx)).sort((a, b) => a - b);
    let min = Infinity;
    for (let k = 0; k < heads.length; k++) min = Math.min(min, ((heads[(k + 1) % heads.length] - heads[k]) + 2 * Math.PI) % (2 * Math.PI));
    if (min < 15 * Math.PI / 180 && e.arms.every(v => v.level === e.arms[0].level))
      add('tight', e.x, e.z, min * 180 / Math.PI, { why: 'acute', node: n, names: [...new Set(e.arms.map(nameOf))].slice(0, 3) });
  }
}
for (const s of spans) if (s.len > 4 && Math.abs(s.dy) / s.len > .14) add('steep', s.x + s.dx / 2, s.z + s.dz / 2, Math.abs(s.dy) / s.len, { name: nameOf(s), level: s.level });
const junctions = [...nodes].filter(([, e]) => e.arms.length > 2);
for (const [n, e] of junctions) for (const s of e.arms) {
  const m = s.a === n ? s.b : s.a, f = nodes.get(m);
  if (m > n && f.arms.length > 2 && s.len < 12 && s.level === 0 && !s.road.junction && !f.arms.some(v => v.road.junction) && once('tight', e.x, e.z, 12))
    add('tight', (e.x + f.x) / 2, (e.z + f.z) / 2, s.len, { why: 'double', names: [...new Set([...e.arms, ...f.arms].map(nameOf))].slice(0, 4) });
}

// Zigzag: a plain node turning one way, the next plain node within 25 m turning back, both over 20°.
for (const s of spans) {
  const e = nodes.get(s.a), f = nodes.get(s.b);
  if (s.len > 25 || !e.turn || !f.turn || e.turn < .35 || f.turn < .35) continue;
  const side = (n, v) => nodes.get(n).arms[0] === v ? nodes.get(n).side : -nodes.get(n).side;
  if (side(s.a, s) === side(s.b, s) && once('zigzag', e.x, e.z, 20))
    add('zigzag', (e.x + f.x) / 2, (e.z + f.z) / 2, Math.min(e.turn, f.turn) * 180 / Math.PI, { name: nameOf(s), len: +s.len.toFixed(1) });
}

// One-way traps: nodes outside the main strongly connected network.
const out = new Map(), inn = new Map();
const push = (m, k, v) => { let b = m.get(k); if (!b) m.set(k, b = []); b.push(v); };
const edge = (a, b) => { push(out, a, b); push(inn, b, a); };
for (const s of spans) { edge(s.a, s.b); if (!s.road.oneWay) edge(s.b, s.a); }
// Leaving through one portal comes back through the other (SP-070 turns around beyond the city).
for (const a of portals) for (const b of portals) if (a !== b) edge(a, b);
const reach = (start, next) => {
  const done = new Set([start]), todo = [start];
  while (todo.length) for (const m of next.get(todo.pop()) ?? []) if (!done.has(m)) { done.add(m); todo.push(m); }
  return done;
};
// Seed from the node with the most arms that can both reach and be reached from 30% of the map: the main network.
const hub = [...nodes].sort((a, b) => b[1].arms.length - a[1].arms.length).map(([n]) => n)
  .find(n => reach(n, out).size > nodes.size * .3 && reach(n, inn).size > nodes.size * .3);
const fwd = reach(hub, out), back = reach(hub, inn);
const trapped = new Map();
for (const s of spans) {
  const kind = !fwd.has(s.a) && !back.has(s.a) ? 'island' : !back.has(s.b) ? 'sink' : !fwd.has(s.a) ? 'source' : null;
  if (!kind) continue;
  const k = `${kind}:${Math.round(s.x / 150)},${Math.round(s.z / 150)}`;
  const t = trapped.get(k) ?? { kind, x: s.x, z: s.z, len: 0, names: new Set() };
  t.len += s.len; t.names.add(nameOf(s));
  trapped.set(k, t);
}
const edgeOfMap = (x, z) => [[-80, 0], [80, 0], [0, -80], [0, 80]].some(([u, v]) => !ground.tile(Math.round((x + u) / 480), Math.round((z + v) / 360)));
for (const t of trapped.values()) add('trap', t.x, t.z, t.len, { why: t.kind, edge: edgeOfMap(t.x, t.z), names: [...t.names].slice(0, 3) });

// Ground streets over water with no bridge.
for (const f of manifest.features) {
  if (f.kind !== 'river' && f.kind !== 'stream') continue;
  for (let k = 0; k + 3 < f.p.length; k += 2) {
    const ax = f.p[k] / 100, az = f.p[k + 1] / 100, bx = f.p[k + 2] / 100, bz = f.p[k + 3] / 100;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, half = Math.hypot(bx - ax, bz - az) / 2;
    for (const s of near(mx, mz, half + 5)) {
      if (s.level > 0 || (s.road.bridge && s.road.bridge !== 'no')) continue;
      const den = s.dx * (bz - az) - s.dz * (bx - ax);
      if (Math.abs(den) < 1e-6) continue;
      const t = ((ax - s.x) * (bz - az) - (az - s.z) * (bx - ax)) / den, u = ((ax - s.x) * s.dz - (az - s.z) * s.dx) / den;
      if (t <= 0 || t >= 1 || u <= 0 || u >= 1 || s.level < 0) continue;
      const x = s.x + t * s.dx, z = s.z + t * s.dz;
      if (once('water', x, z, 20)) add('water', x, z, f.kind === 'river' ? 2 : 1, { river: f.name ?? f.kind, name: nameOf(s) });
    }
  }
}

// Tunnels poking out of the ground and ground through bridge decks, away from the portals.
for (const s of spans) {
  if (!s.level) continue;
  for (let k = 1; k < 4; k++) {
    const x = s.x + s.dx * k / 4, z = s.z + s.dz * k / 4, y = s.y + s.dy * k / 4;
    const tile = ground.tile(Math.round(x / 480), Math.round(z / 360));
    if (!tile) continue;
    const terrain = ground.height(tile, x, z);
    const bad = s.level < 0 ? y + 1 - terrain : terrain - (y - 1);
    if (bad > 0 && once('tube', x, z, 25)) add('tube', x, z, bad, { level: s.level, name: nameOf(s), clearance: +(s.level < 0 ? terrain - y : y - terrain).toFixed(1) });
  }
}

const counts = {};
for (const f of found) counts[f.kind] = (counts[f.kind] ?? 0) + 1;
found.sort((a, b) => a.kind.localeCompare(b.kind) || b.score - a.score);
fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'out', `${place}-network.json`), JSON.stringify(found));
console.log('network', spans.length, 'spans', JSON.stringify(counts));
if (process.argv.includes('--json')) for (const f of found) console.log(JSON.stringify(f));
