/**
 * Tests for the 'cells' road pattern (src/app/models/road-grid.ts) - VB-C1. Not part of the game.
 *
 * Bundles the REAL module with esbuild (in memory) and checks the catalog, the bit-for-bit match with the
 * k9 kit (.phase-notes/vb-prep-ab), map invariants, the 'lines' and 'uniform' regressions, the junction and
 * street-point helpers against brute force, determinism, memo behaviour and speed.
 *
 * Usage: node tools/perf/test-road-cells.cjs   (prints PASS/FAIL per test; exit code 1 if any fails)
 */
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..', '..');
const built = esbuild.buildSync({
  entryPoints: [path.join(ROOT, 'src/app/models/road-grid.ts')],
  bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'error',
  tsconfig: path.join(ROOT, 'tsconfig.app.json'),
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', built.outputFiles[0].text)(mod, mod.exports, require);
const RG = mod.exports;
const C = RG.ROAD_LINE;

const KIT_DIR = process.env.K9_KIT_DIR || path.join(ROOT, '.phase-notes/vb-prep-ab');
let kit = null, cat = null;
try {
  kit = require(path.join(KIT_DIR, 'k9-maze-model.cjs'));
  cat = require(path.join(KIT_DIR, 'k9-catalog.cjs'));
} catch (e) { kit = null; cat = null; }

const GOLDEN = '52788329';
const CHECKSUM = '1a6da471';
const SIG_SIZES = [322, 70, 89, 17, 125, 21, 89, 18, 21, 4, 33, 6, 125, 30, 33, 8, 45, 10,
  322, 70, 89, 18, 125, 30, 89, 17, 21, 4, 33, 8, 125, 21, 33, 6, 45, 10];

let failures = 0;
let total = 0;
let skipped = 0;
function test(n, name, fn) {
  let det = '';
  let ok = false;
  try { det = fn() || ''; ok = true; } catch (e) { det = e.message; }
  total++;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${String(n).padStart(3)}  ${name}${det ? '  - ' + det : ''}`);
}
function expect(c, msg) { if (!c) throw new Error(msg); }
function needKit() { if (!kit || !cat) throw new Error('kit missing: .phase-notes/vb-prep-ab/k9-maze-model.cjs'); }

function makeRng(seed) {
  let s = (seed | 0) || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s >>> 0; };
}
const U32 = 4294967296;

function bitAt(i, j) { return (RG.segX(i, j) ? 1 : 0) | (RG.segZ(i, j) ? 2 : 0); }
function fnvStep(h, b) { return Math.imul(h ^ b, 16777619) >>> 0; }
function goldenDirect() {
  let h = 2166136261 >>> 0;
  for (let i = -64; i <= 63; i++) for (let j = -64; j <= 63; j++) h = fnvStep(h, bitAt(i, j));
  return h.toString(16);
}
function goldenOrdered(order) {
  const bits = new Uint8Array(16384);
  for (let k = 0; k < order.length; k++) {
    const p = order[k];
    bits[p] = bitAt((p >> 7) - 64, (p & 127) - 64);
  }
  let h = 2166136261 >>> 0;
  for (let p = 0; p < 16384; p++) h = fnvStep(h, bits[p]);
  return h.toString(16);
}
function identityOrder() { const o = new Int32Array(16384); for (let p = 0; p < 16384; p++) o[p] = p; return o; }

function isRectPartition(m) {
  const lab = new Int8Array(9).fill(-1);
  const joined = (x, z, dx, dz) => (dx === 1 ? ((m >> (x * 3 + z)) & 1) === 0 : ((m >> (6 + z * 3 + x)) & 1) === 0);
  let n = 0;
  for (let q = 0; q < 9; q++) {
    if (lab[q] >= 0) continue;
    const stack = [q];
    lab[q] = n;
    while (stack.length) {
      const c = stack.pop(), x = c % 3, z = (c - x) / 3;
      const nb = [];
      if (x < 2 && joined(x, z, 1, 0)) nb.push(c + 1);
      if (x > 0 && joined(x - 1, z, 1, 0)) nb.push(c - 1);
      if (z < 2 && joined(x, z, 0, 1)) nb.push(c + 3);
      if (z > 0 && joined(x, z - 1, 0, 1)) nb.push(c - 3);
      for (const d of nb) if (lab[d] < 0) { lab[d] = n; stack.push(d); }
    }
    n++;
  }
  for (let l = 0; l < n; l++) {
    let x0 = 9, x1 = -1, z0 = 9, z1 = -1, cnt = 0;
    for (let q = 0; q < 9; q++) {
      if (lab[q] !== l) continue;
      const x = q % 3, z = (q - x) / 3;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); cnt++;
    }
    if ((x1 - x0 + 1) * (z1 - z0 + 1) !== cnt) return false;
  }
  let canon = 0;
  for (let u = 1; u <= 2; u++) for (let v = 0; v < 3; v++) if (lab[v * 3 + u - 1] !== lab[v * 3 + u]) canon |= 1 << ((u - 1) * 3 + v);
  for (let w = 1; w <= 2; w++) for (let s = 0; s < 3; s++) if (lab[(w - 1) * 3 + s] !== lab[w * 3 + s]) canon |= 1 << (6 + (w - 1) * 3 + s);
  return canon === m;
}

function checksumOf(ms, cd) {
  let h = 2166136261 >>> 0;
  for (let k = 0; k < ms.length; k++) {
    h = Math.imul(h ^ ms[k], 16777619) >>> 0;
    h = Math.imul(h ^ (cd[k] >>> 0), 16777619) >>> 0;
  }
  return h.toString(16);
}

const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function frameLine(n) { return (((n % 3) + 3) % 3) === 0; }

function runStats(lo, hi) {
  let maxRun = 0, counted = 0;
  const frameRuns = [];
  const scan = (present, isFrame) => {
    let s = null;
    for (let k = lo; k <= hi; k++) {
      const p = k <= hi - 1 && present(k);
      if (p) { if (s === null) s = k; continue; }
      if (s === null) continue;
      const e = k - 1;
      const start = s;
      const bounded = start > lo && e + 1 <= hi - 1;
      s = null;
      if (!bounded) continue;
      const len = e - start + 1;
      counted++;
      if (len > maxRun) maxRun = len;
      if (isFrame) frameRuns.push(len);
    }
  };
  for (let i = lo; i <= hi; i++) scan((j) => RG.segX(i, j), frameLine(i));
  for (let j = lo; j <= hi; j++) scan((i) => RG.segZ(i, j), frameLine(j));
  return { maxRun, counted, frameRuns };
}

function rectCheck(lo, hi) {
  const n = hi - lo;
  const idx = (i, j) => (i - lo) * n + (j - lo);
  const comp = new Int32Array(n * n).fill(-1);
  let nc = 0, maxW = 0, maxD = 0;
  for (let i0 = lo; i0 < hi; i0++) {
    for (let j0 = lo; j0 < hi; j0++) {
      if (comp[idx(i0, j0)] >= 0) continue;
      const stack = [[i0, j0]];
      comp[idx(i0, j0)] = nc;
      let mi = i0, Mi = i0, mj = j0, Mj = j0, cnt = 0;
      while (stack.length) {
        const [i, j] = stack.pop();
        cnt++;
        mi = Math.min(mi, i); Mi = Math.max(Mi, i); mj = Math.min(mj, j); Mj = Math.max(Mj, j);
        const nb = [];
        if (i + 1 <= hi - 1 && !RG.segX(i + 1, j)) nb.push([i + 1, j]);
        if (i - 1 >= lo && !RG.segX(i, j)) nb.push([i - 1, j]);
        if (j + 1 <= hi - 1 && !RG.segZ(i, j + 1)) nb.push([i, j + 1]);
        if (j - 1 >= lo && !RG.segZ(i, j)) nb.push([i, j - 1]);
        for (const [a, b] of nb) if (comp[idx(a, b)] < 0) { comp[idx(a, b)] = nc; stack.push([a, b]); }
      }
      const w = Mi - mi + 1, d = Mj - mj + 1;
      expect(w * d === cnt, `component at (${i0},${j0}) is not a rectangle: ${w}x${d} vs ${cnt} squares`);
      expect(w <= 3 && d <= 3, `component at (${i0},${j0}) is ${w}x${d} units`);
      maxW = Math.max(maxW, w); maxD = Math.max(maxD, d);
      nc++;
    }
  }
  for (let i = lo + 1; i <= hi - 1; i++) {
    for (let j = lo; j <= hi - 1; j++) {
      if (RG.segX(i, j)) expect(comp[idx(i - 1, j)] !== comp[idx(i, j)], `segX(${i},${j}) present inside one block`);
    }
  }
  for (let i = lo; i <= hi - 1; i++) {
    for (let j = lo + 1; j <= hi - 1; j++) {
      if (RG.segZ(i, j)) expect(comp[idx(i, j - 1)] !== comp[idx(i, j)], `segZ(${i},${j}) present inside one block`);
    }
  }
  return { components: nc, maxW, maxD };
}

function degreeStats(lo, hi) {
  let dead = 0, ell = 0, nodes = 0;
  for (let i = lo + 1; i <= hi - 1; i++) {
    for (let j = lo + 1; j <= hi - 1; j++) {
      nodes++;
      const a = RG.armsAt(i, j), deg = RG.nodeDegree(i, j);
      if (deg === 1) { dead++; expect(false, `dead end at (${i},${j})`); }
      if (deg === 2 && (a & 3) !== 0 && (a & 12) !== 0) { ell++; expect(false, `L corner at (${i},${j})`); }
    }
  }
  return { dead, ell, nodes };
}

function connectivity(lo, hi) {
  const n = hi - lo + 1;
  const id = (i, j) => (i - lo) * n + (j - lo);
  const hasEdge = (i, j) =>
    (j + 1 <= hi && RG.segX(i, j)) || (j - 1 >= lo && RG.segX(i, j - 1)) || (i + 1 <= hi && RG.segZ(i, j)) || (i - 1 >= lo && RG.segZ(i - 1, j));
  let live = 0;
  for (let i = lo; i <= hi; i++) for (let j = lo; j <= hi; j++) if (hasEdge(i, j)) live++;
  const seen = new Uint8Array(n * n);
  const stack = [[0, 0]];
  seen[id(0, 0)] = 1;
  let visited = 0;
  while (stack.length) {
    const [i, j] = stack.pop();
    visited++;
    const go = (a, b) => { if (!seen[id(a, b)]) { seen[id(a, b)] = 1; stack.push([a, b]); } };
    if (j + 1 <= hi && RG.segX(i, j)) go(i, j + 1);
    if (j - 1 >= lo && RG.segX(i, j - 1)) go(i, j - 1);
    if (i + 1 <= hi && RG.segZ(i, j)) go(i + 1, j);
    if (i - 1 >= lo && RG.segZ(i - 1, j)) go(i - 1, j);
  }
  expect(visited === live, `${live - visited} of ${live} live nodes are not connected to (0,0) in [${lo},${hi}]`);
  for (const [i, j] of [[12, 0], [-12, 0]]) expect(seen[id(i, j)] === 1, `(${i},${j}) not connected`);
  for (let a = Math.ceil(lo / 3); a <= Math.floor(hi / 3); a++) {
    for (let b = Math.ceil(lo / 3); b <= Math.floor(hi / 3); b++) {
      expect(RG.armsAt(a * 3, b * 3) === 15, `cell corner (${a * 3},${b * 3}) is not a +`);
    }
  }
  return live;
}

// ================================ catalog and map version ================================
test(2, 'catalog 322 ascending rectangle partitions; signature sizes; CDF slices; checksum', () => {
  const t = RG._roadCellsCatalogForTests();
  expect(t.catalog.length === 322, `catalog size ${t.catalog.length}`);
  for (let k = 1; k < t.catalog.length; k++) expect(t.catalog[k] > t.catalog[k - 1], `not ascending at ${k}`);
  for (let k = 0; k < t.catalog.length; k++) expect(isRectPartition(t.catalog[k]), `mask ${t.catalog[k]} is not a rectangle partition`);
  const expected = [];
  for (let m = 0; m < 4096; m++) if (isRectPartition(m)) expected.push(m);
  expect(expected.length === 322, `flood-fill finds ${expected.length} partitions in 0..4095`);
  for (let k = 0; k < 322; k++) expect(expected[k] === t.catalog[k], `catalog differs from the flood-fill set at ${k}`);
  expect(t.sigOff.length === 37, `sigOff length ${t.sigOff.length}`);
  for (let s = 0; s < 36; s++) {
    const size = t.sigOff[s + 1] - t.sigOff[s];
    expect(size === SIG_SIZES[s], `signature ${s}: ${size} masks, expected ${SIG_SIZES[s]}`);
    for (let k = t.sigOff[s] + 1; k < t.sigOff[s + 1]; k++) expect(t.sigCdf[k] > t.sigCdf[k - 1], `signature ${s}: CDF not strictly increasing at ${k}`);
    expect(t.sigCdf[t.sigOff[s + 1] - 1] === 4294967296, `signature ${s}: CDF does not end at 2^32`);
  }
  expect(t.sigMask.length === t.sigOff[36] && t.sigCdf.length === t.sigOff[36], 'table lengths');
  const sum = checksumOf(t.sigMask, t.sigCdf);
  expect(sum === CHECKSUM, `checksum ${sum}, expected ${CHECKSUM}`);
  return `${t.catalog.length} masks, ${t.sigOff[36]} signature entries, checksum ${sum}`;
});

const NAME_3A = 'bit-for-bit vs the k9 kit (V2 tight / midBig2): tables, segX/segZ, cellSig/cellMask, 200k far samples';
if (!kit || !cat) {
  skipped++;
  const kitShown = path.relative(ROOT, KIT_DIR);
  console.log(`SKIP  ${'3a'.padStart(3)}  ${NAME_3A}  - k9 kit not found in ${kitShown.startsWith('..') ? KIT_DIR : kitShown} (git-excluded); 3b golden fingerprint ${GOLDEN} still guards the map`);
} else test('3a', NAME_3A, () => {
  needKit();
  const V2 = kit.makeMaze({ P: 4, Q: 4, caps: '12', ev: 'tight', weight: 'midBig2', name: 'V2' });
  expect(V2.checksum === CHECKSUM, `kit checksum ${V2.checksum}`);
  for (let s = 0; s < 36; s++) expect(V2.sigCount[s] === SIG_SIZES[s], `kit signature ${s} size ${V2.sigCount[s]}`);
  const t = RG._roadCellsCatalogForTests();
  expect(cat.CATALOG.length === t.catalog.length, 'kit catalog size');
  for (let k = 0; k < t.catalog.length; k++) expect(cat.CATALOG[k].mask === t.catalog[k], `catalog element ${k}`);
  for (let i = -64; i <= 63; i++) {
    for (let j = -64; j <= 63; j++) {
      expect(RG.segX(i, j) === V2.segX(i, j), `segX(${i},${j}) differs from the kit`);
      expect(RG.segZ(i, j) === V2.segZ(i, j), `segZ(${i},${j}) differs from the kit`);
    }
  }
  for (let a = -60; a <= 60; a++) {
    for (let b = -60; b <= 60; b++) {
      expect(RG._cellSigForTests(a, b) === V2.cellSig(a, b), `cellSig(${a},${b})`);
      expect(RG._cellMaskForTests(a, b) === V2.cellMask(a, b), `cellMask(${a},${b})`);
    }
  }
  const rnd = makeRng(2024);
  for (let k = 0; k < 200000; k++) {
    const i = (rnd() % 4000001) - 2000000, j = (rnd() % 4000001) - 2000000;
    expect(RG.segX(i, j) === V2.segX(i, j) && RG.segZ(i, j) === V2.segZ(i, j), `far sample (${i},${j})`);
  }
  return 'tables, 128x128 segments, 121x121 cells and 200k far samples all equal';
});

test('3b', `golden fingerprint over [-64,63]^2 = ${GOLDEN}; armsAt = composition of segX/segZ`, () => {
  const h = goldenDirect();
  expect(h === GOLDEN, `fingerprint ${h}, expected ${GOLDEN}`);
  for (let i = -64; i <= 63; i++) {
    for (let j = -64; j <= 63; j++) {
      const a = (RG.segX(i, j) ? 1 : 0) | (RG.segX(i, j - 1) ? 2 : 0) | (RG.segZ(i, j) ? 4 : 0) | (RG.segZ(i - 1, j) ? 8 : 0);
      expect(RG.armsAt(i, j) === a, `armsAt(${i},${j})`);
    }
  }
  return `fingerprint ${h}`;
});

// ================================ map invariants ================================
test(4, 'cells invariants: rectangles, widths <= 3, no dead ends / L corners, connectivity, fixed chunks, runs', () => {
  const notes = [];
  for (const [lo, hi] of [[-20, 20], [-64, 63]]) {
    const r = rectCheck(lo, hi);
    const d = degreeStats(lo, hi);
    const runs = runStats(lo, hi);
    expect(runs.maxRun <= 12, `window [${lo},${hi}]: straight run of ${runs.maxRun} segments`);
    notes.push(`[${lo},${hi}]: ${r.components} blocks (max ${r.maxW}x${r.maxD}), dead ends ${d.dead}, L ${d.ell}, max straight run ${runs.maxRun} (${runs.counted} bounded runs)`);
  }
  for (const [lo, hi] of [[-21, 21], [-63, 63]]) {
    const live = connectivity(lo, hi);
    const runs = runStats(lo, hi);
    expect(runs.frameRuns.length >= 10, `window [${lo},${hi}]: only ${runs.frameRuns.length} frame runs`);
    for (const len of runs.frameRuns) expect(len === 11, `window [${lo},${hi}]: frame run of ${len} segments`);
    notes.push(`[${lo},${hi}]: ${live} live nodes connected, ${runs.frameRuns.length} frame runs of 11`);
  }
  for (const [i, j] of [[0, 0], [12, 0], [-12, 0]]) expect(RG.armsAt(i, j) === 15, `fixed chunk (${i},${j}) is not a +`);
  let vv = 0, hh = 0, vh = 0, brk = 0, evs = 0, cells = 0;
  for (let a = -60; a <= 60; a++) {
    for (let b = -60; b <= 60; b++) {
      cells++;
      if (RG._brokenVForTests(a, b) && RG._brokenVForTests(a + 1, b)) vv++;
      if (RG._brokenHForTests(a, b) && RG._brokenHForTests(a, b + 1)) hh++;
      if (RG._evVForTests(a, b) && RG._evHForTests(a, b)) vh++;
      brk += (RG._brokenVForTests(a, b) ? 1 : 0) + (RG._brokenHForTests(a, b) ? 1 : 0);
      evs += (RG._evVForTests(a, b) && ((a + b) & 1) === 0 ? 1 : 0) + (RG._evHForTests(a, b) && ((a + b) & 1) === 1 ? 1 : 0);
    }
  }
  expect(vv === 0 && hh === 0 && vh === 0, `exclusivity violations W&E ${vv}, S&N ${hh}, V&H ${vh}`);
  notes.push(`cells [-60,60]^2: W&E ${vv}, S&N ${hh}, V&H ${vh}, breaks/cell ${(brk / cells).toFixed(3)}, events/cell ${(evs / cells).toFixed(3)}`);
  return notes.join('; ');
});

// ================================ cells sanity against brute force ================================
function structuredSamples() {
  const s = [[0, 0], [-0, -0], [-0, 0], [0, -0]];
  for (let i = -30; i <= 30; i++) {
    for (let j = -30; j <= 30; j++) {
      s.push([i * C, j * C], [i * C + 40, j * C], [i * C, j * C + 40], [i * C + 40, j * C + 40]);
    }
  }
  const rnd = makeRng(4242);
  for (let k = 0; k < 20000; k++) s.push([(rnd() / U32 - 0.5) * 3000, (rnd() / U32 - 0.5) * 3000]);
  return s;
}

function bruteJunction(x, z) {
  const i0 = Math.round(x / C) - 6, j0 = Math.round(z / C) - 6;
  let best = Infinity, bi = 0, bj = 0;
  for (let i = i0; i <= i0 + 12; i++) {
    for (let j = j0; j <= j0 + 12; j++) {
      if (!RG.isJunction(i, j)) continue;
      const dx = x - i * C, dz = z - j * C;
      const d2 = dx * dx + dz * dz;
      if (d2 <= best) { best = d2; bi = i; bj = j; }
    }
  }
  return { i: bi, j: bj };
}

function bruteStreet(x, z) {
  const gap = (v, lo) => (v < lo ? lo - v : (v > lo + C ? v - (lo + C) : 0));
  let bxD = Infinity, bxI = 0, bxJ = 0, bzD = Infinity, bzI = 0, bzJ = 0;
  const xi0 = Math.round(x / C) - 6, xj0 = Math.floor(z / C) - 6;
  for (let i = xi0; i <= xi0 + 12; i++) {
    for (let j = xj0; j <= xj0 + 12; j++) {
      if (!RG.segX(i, j)) continue;
      const lat = x - i * C, g = gap(z, j * C);
      const d2 = lat * lat + g * g;
      if (d2 <= bxD) { bxD = d2; bxI = i; bxJ = j; }
    }
  }
  const zi0 = Math.floor(x / C) - 6, zj0 = Math.round(z / C) - 6;
  for (let i = zi0; i <= zi0 + 12; i++) {
    for (let j = zj0; j <= zj0 + 12; j++) {
      if (!RG.segZ(i, j)) continue;
      const lat = z - j * C, g = gap(x, i * C);
      const d2 = lat * lat + g * g;
      if (d2 <= bzD) { bzD = d2; bzI = i; bzJ = j; }
    }
  }
  const clamp = (v, lo) => (v < lo ? lo : (v > lo + C ? lo + C : v));
  if (bzD < bxD) return { alongX: true, i: bzI, j: bzJ, x: clamp(x, bzI * C), z: bzJ * C, dist: Math.sqrt(bzD) };
  return { alongX: false, i: bxI, j: bxJ, x: bxI * C, z: clamp(z, bxJ * C), dist: Math.sqrt(bxD) };
}

test(7, 'cells helpers: stepNode / walkNode / nearestJunction / nearestStreetPoint2D / streetLine vs brute force', () => {
  const out = { i: 0, j: 0 };
  const notes = [];
  let stepChecks = 0, histogram = [0, 0, 0, 0];
  for (let i = -30; i <= 30; i++) {
    for (let j = -30; j <= 30; j++) {
      for (const [dx, dz] of DIRS4) {
        out.i = 12345; out.j = 12345;
        const moved = RG.stepNode(i, j, dx, dz, out);
        if (!RG.hasArm(i, j, dx, dz)) {
          expect(!moved && out.i === i && out.j === j, `stepNode without arm (${i},${j},${dx},${dz})`);
          continue;
        }
        expect(moved, `stepNode with arm returned false (${i},${j},${dx},${dz})`);
        const n = Math.abs(out.i - i) + Math.abs(out.j - j);
        expect(n >= 1 && n <= 3, `stepNode (${i},${j},${dx},${dz}) moved ${n} steps`);
        expect(out.i - i === n * dx && out.j - j === n * dz, `stepNode (${i},${j},${dx},${dz}) left the direction`);
        for (let t = 0; t < n; t++) {
          const ci = i + t * dx, cj = j + t * dz;
          expect(RG.hasArm(ci, cj, dx, dz), `stepNode (${i},${j},${dx},${dz}) crosses an absent segment at step ${t}`);
          if (t >= 1) expect(!RG.isJunction(ci, cj), `stepNode (${i},${j},${dx},${dz}) skipped the junction at step ${t}`);
        }
        expect(RG.isJunction(out.i, out.j) || !RG.hasArm(out.i, out.j, dx, dz), `stepNode (${i},${j},${dx},${dz}) stopped at a non-junction with an onward arm`);
        histogram[n]++;
        stepChecks++;
        for (let k = 0; k <= 6; k++) {
          const mv = RG.walkNode(i, j, dx, dz, k, out);
          let ci = i, cj = j;
          const ref = { i: 0, j: 0 };
          for (let s = 0; s < k; s++) {
            if (!RG.stepNode(ci, cj, dx, dz, ref)) break;
            ci = ref.i; cj = ref.j;
          }
          expect(out.i === ci && out.j === cj, `walkNode (${i},${j},${dx},${dz},${k})`);
          expect(mv === (ci !== i || cj !== j), `walkNode flag (${i},${j},${dx},${dz},${k})`);
        }
      }
      for (const [dx, dz] of [[0, 0], [1, -1], [1, 1], [-0, 0]]) {
        out.i = 777; out.j = 777;
        expect(!RG.hasArm(i, j, dx, dz), `hasArm invalid (${i},${j},${dx},${dz})`);
        expect(!RG.stepNode(i, j, dx, dz, out) && out.i === i && out.j === j, `stepNode invalid (${i},${j},${dx},${dz})`);
        expect(!RG.walkNode(i, j, dx, dz, 3, out) && out.i === i && out.j === j, `walkNode invalid (${i},${j},${dx},${dz})`);
      }
    }
  }
  notes.push(`${stepChecks} steps (1 step ${histogram[1]}, 2 steps ${histogram[2]}, 3 steps ${histogram[3]})`);

  const nj = { i: 0, j: 0 };
  const sp = { x: 0, z: 0, alongX: false, i: 0, j: 0, dist: 0 };
  const samples = structuredSamples();
  let maxDist = 0;
  for (const [x, z] of samples) {
    RG.nearestJunction(x, z, nj);
    const bj = bruteJunction(x, z);
    expect(RG.isJunction(nj.i, nj.j), `nearestJunction (${x},${z}) is not a junction`);
    expect(nj.i === bj.i && nj.j === bj.j, `nearestJunction (${x},${z}) = (${nj.i},${nj.j}), brute force (${bj.i},${bj.j})`);
    RG.nearestStreetPoint2D(x, z, sp);
    const bs = bruteStreet(x, z);
    expect(sp.i === bs.i && sp.j === bs.j && sp.alongX === bs.alongX, `nearestStreetPoint2D (${x},${z}) segment differs from brute force`);
    expect(Math.abs(sp.x - bs.x) < 1e-9 && Math.abs(sp.z - bs.z) < 1e-9 && Math.abs(sp.dist - bs.dist) < 1e-9, `nearestStreetPoint2D (${x},${z}) point differs from brute force`);
    if (sp.alongX) expect(RG.segZ(sp.i, sp.j) && sp.z === sp.j * C && sp.x >= sp.i * C && sp.x <= sp.i * C + C, `result off the segment (${x},${z})`);
    else expect(RG.segX(sp.i, sp.j) && sp.x === sp.i * C && sp.z >= sp.j * C && sp.z <= sp.j * C + C, `result off the segment (${x},${z})`);
    expect(sp.dist <= 120 + 1e-6, `nearestStreetPoint2D (${x},${z}) dist ${sp.dist}`);
    maxDist = Math.max(maxDist, sp.dist);
    expect(RG.streetLine(x, z, sp.alongX) === (sp.alongX ? sp.z : sp.x), `streetLine invariant (${x},${z})`);
  }
  notes.push(`${samples.length} positions, max street distance ${maxDist.toFixed(2)} m`);

  const rnd = makeRng(31337);
  let onSeg = 0;
  for (let k = 0; k < 20000; k++) {
    const i = (rnd() % 201) - 100, j = (rnd() % 201) - 100, t = [0, 0.25, 0.5, 1][rnd() % 4];
    let x, z;
    if (RG.segX(i, j) && (k & 1) === 0) { x = i * C; z = j * C + t * C; }
    else if (RG.segZ(i, j)) { x = i * C + t * C; z = j * C; }
    else continue;
    RG.nearestStreetPoint2D(x, z, sp);
    expect(sp.dist === 0 && sp.x === x && sp.z === z, `point on a street (${x},${z}) moved to (${sp.x},${sp.z}) dist ${sp.dist}`);
    expect(RG.streetLine(x, z, sp.alongX) === (sp.alongX ? sp.z : sp.x), `streetLine invariant on street (${x},${z})`);
    onSeg++;
  }
  notes.push(`${onSeg} on-street points`);

  const SPECIAL = [NaN, Infinity, -Infinity, 1e300, -1e300, -0, 0, 5e-324, 1, -1];
  for (const x of SPECIAL) {
    for (const z of SPECIAL) {
      expect(typeof RG.nearestJunction(x, z, nj).i === 'number', `nearestJunction special (${x},${z})`);
      const p = RG.nearestStreetPoint2D(x, z, sp);
      expect(typeof p.x === 'number' && typeof p.alongX === 'boolean' && typeof p.dist === 'number', `nearestStreetPoint2D special (${x},${z})`);
      expect(typeof RG.streetLine(x, z, true) === 'number' && typeof RG.streetLine(x, z, false) === 'number', `streetLine special (${x},${z})`);
      expect(typeof RG.segX(x, z) === 'boolean' && typeof RG.segZ(x, z) === 'boolean', `seg special (${x},${z})`);
      expect(typeof RG.armsAt(x, z) === 'number' && typeof RG.nodeDegree(x, z) === 'number' && typeof RG.isJunction(x, z) === 'boolean', `node special (${x},${z})`);
      for (const dx of SPECIAL) {
        for (const dz of SPECIAL) {
          expect(typeof RG.hasArm(x, z, dx, dz) === 'boolean', `hasArm special (${x},${z},${dx},${dz})`);
          expect(typeof RG.stepNode(x, z, dx, dz, nj) === 'boolean', `stepNode special (${x},${z},${dx},${dz})`);
          expect(typeof RG.walkNode(x, z, dx, dz, 5, nj) === 'boolean', `walkNode special (${x},${z},${dx},${dz})`);
        }
      }
    }
  }
  for (const k of [Infinity, NaN, 1e300, -3]) expect(typeof RG.walkNode(0, 0, 1, 0, k, nj) === 'boolean', `walkNode k=${k}`);
  notes.push('special values complete');
  return notes.join('; ');
});

// ================================ determinism and memo ================================
test(8, 'determinism: forward / reverse / seeded permutation / memo off all give the golden fingerprint; memo reset and slot collisions', () => {
  const notes = [];
  const fwd = goldenDirect();
  expect(fwd === GOLDEN, `forward ${fwd}`);
  const rev = identityOrder().reverse();
  const hr = goldenOrdered(rev);
  expect(hr === GOLDEN, `reverse ${hr}`);
  const perm = identityOrder();
  const rnd = makeRng(5);
  for (let p = perm.length - 1; p > 0; p--) {
    const q = rnd() % (p + 1);
    const tmp = perm[p]; perm[p] = perm[q]; perm[q] = tmp;
  }
  const hp = goldenOrdered(perm);
  expect(hp === GOLDEN, `permutation ${hp}`);
  RG._setCellMemoForTests(false);
  const hm = goldenDirect();
  RG._setCellMemoForTests(true);
  expect(hm === GOLDEN, `memo off ${hm}`);
  notes.push(`fingerprints ${fwd}/${hr}/${hp}/${hm}`);

  goldenDirect();
  const filled = RG._cellMemoFilledForTests();
  expect(filled > 0, 'memo not filled after queries');
  RG._setCellMemoForTests(true);
  expect(RG._cellMemoFilledForTests() === 0, 'memo not reset by _setCellMemoForTests');
  expect(goldenDirect() === GOLDEN, 'fingerprint changed after memo reset');
  notes.push(`memo slots filled ${filled}, reset to 0`);

  for (const [a, b] of [[NaN, NaN], [Infinity, 0], [-Infinity, 3], [1e300, 5], [5, 1e300], [2 ** 31 * 3, 0]]) {
    RG.segX(a, b);
    RG.segZ(a, b);
  }
  const hpz = goldenDirect();
  expect(hpz === GOLDEN, `memo poisoned by non-int32 cell indices: fingerprint ${hpz}`);
  notes.push('non-int32 cell indices leave the memo clean');

  const cells = [];
  const r2 = makeRng(8);
  for (let k = 0; k < 2000; k++) cells.push([(r2() % 2001) - 1000, (r2() % 2001) - 1000]);
  RG._setCellMemoForTests(false);
  const expected = cells.map(([a, b]) => [RG._cellMaskForTests(a, b), RG._cellMaskForTests(a, b + 4096)]);
  RG._setCellMemoForTests(true);
  for (let pass = 0; pass < 3; pass++) {
    for (let k = 0; k < cells.length; k++) {
      const [a, b] = cells[k];
      expect(RG._cellMaskForTests(a, b) === expected[k][0], `collision pair (${a},${b}) pass ${pass}`);
      expect(RG._cellMaskForTests(a, b + 4096) === expected[k][1], `collision pair (${a},${b + 4096}) pass ${pass}`);
      expect(RG._cellMaskForTests(a, b) === expected[k][0], `collision pair (${a},${b}) re-query pass ${pass}`);
    }
  }
  notes.push('2000 slot-sharing pairs interleaved');
  return notes.join('; ');
});

// ================================ speed ================================
test(9, 'speed: 1e6 segX queries, random / coherent, memo on / off (hard fail only at 10x)', () => {
  const N = 1000000;
  const I = new Int32Array(N), J = new Int32Array(N);
  const rndS = makeRng(1234);
  const Ir = new Int32Array(N), Jr = new Int32Array(N);
  for (let k = 0; k < N; k++) {
    Ir[k] = (rndS() % 4001) - 2000; Jr[k] = (rndS() % 4001) - 2000;
    I[k] = ((k / 2001) | 0) % 2001 - 1000; J[k] = (k % 2001) - 1000;
  }
  let sink = 0;
  const run = (xs, zs) => {
    const t0 = process.hrtime.bigint();
    let s = 0;
    for (let k = 0; k < N; k++) if (RG.segX(xs[k], zs[k])) s++;
    const dt = Number(process.hrtime.bigint() - t0);
    sink += s;
    return dt / N;
  };
  const results = {};
  for (const memo of [true, false]) {
    for (const [label, xs, zs] of [['random', Ir, Jr], ['coherent', I, J]]) {
      RG._setCellMemoForTests(memo);
      for (let k = 0; k < 200000; k++) sink += RG.segX(xs[k], zs[k]) ? 1 : 0;
      const heap0 = process.memoryUsage().heapUsed;
      let best = Infinity;
      for (let rep = 0; rep < 3; rep++) best = Math.min(best, run(xs, zs));
      const heapDelta = process.memoryUsage().heapUsed - heap0;
      results[`${label}/${memo ? 'memo' : 'nomemo'}`] = best;
      console.log(`      ${label.padEnd(8)} memo ${memo ? 'on ' : 'off'}: ${best.toFixed(1)} ns/query, heap delta ${(heapDelta / 1024).toFixed(0)} KiB`);
    }
  }
  RG._setCellMemoForTests(true);
  expect(results['random/nomemo'] <= 1500, `no-memo random ${results['random/nomemo'].toFixed(1)} ns > 1500`);
  expect(results['coherent/nomemo'] <= 1000, `no-memo coherent ${results['coherent/nomemo'].toFixed(1)} ns > 1000`);
  return Object.entries(results).map(([k, v]) => `${k} ${v.toFixed(1)} ns`).join(', ') + ` (sink ${sink})`;
});

console.log(failures ? `\nFAIL: ${failures} of ${total} tests failed` : `\nPASS: all ${total} tests passed${skipped ? ` (${skipped} skipped)` : ''}`);
process.exit(failures ? 1 : 0);
