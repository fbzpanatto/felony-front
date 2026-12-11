const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..', '..');

async function load() {
  const contents = "export { snapToGrid, DIRS, nearestDir } from './src/app/models/grid-nav';\n" +
    "export * as RG from './src/app/models/road-grid'; export { CONFIG } from './src/app/models/constants';";
  const r = await esbuild.build({
    stdin: { contents, resolveDir: ROOT, loader: 'ts' },
    bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'error',
    tsconfig: path.join(ROOT, 'tsconfig.app.json'),
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', r.outputFiles[0].text)(mod, mod.exports, require);
  const e = mod.exports;
  return { snapToGrid: e.snapToGrid, DIRS: e.DIRS, nearestDir: e.nearestDir, RG: e.RG, CONFIG: e.CONFIG };
}

function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let failures = 0;
let executed = 0;
function test(id, name, fn) {
  let detail = '';
  let ok = false;
  try { detail = fn() || ''; ok = true; } catch (e) { detail = e && e.message ? e.message : String(e); }
  executed++;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${String(id).padEnd(3)} ${name}${detail ? '  — ' + detail : ''}`);
}
function expect(cond, msg) { if (!cond) throw new Error(msg); }
const show = (v) => (Object.is(v, -0) ? '-0' : String(v));

load().then(({ snapToGrid, DIRS, nearestDir, RG, CONFIG }) => {
  const L = RG.ROAD_LINE;
  const HALF = CONFIG.ROAD_W / 2;
  const RW = HALF;

  function gap(v, lo) { if (v < lo) return lo - v; const hi = lo + L; if (v > hi) return v - hi; return 0; }
  function bruteOnRoad(x, z, m) {
    const rw = RW - (m === undefined ? 0 : m);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    const ri = Math.round(x / L), fj = Math.floor(z / L), rj = Math.round(z / L), fi = Math.floor(x / L);
    for (let a = -4; a <= 4; a++) { const i = ri + a; if (!(Math.abs(x - i * L) < rw)) continue;
      for (let b = -4; b <= 4; b++) { const j = fj + b; if (gap(z, j * L) < rw && RG.segX(i, j)) return true; } }
    for (let a = -4; a <= 4; a++) { const j = rj + a; if (!(Math.abs(z - j * L) < rw)) continue;
      for (let b = -4; b <= 4; b++) { const i = fi + b; if (gap(x, i * L) < rw && RG.segZ(i, j)) return true; } }
    return false;
  }
  function bruteJunction(x, z) {
    const i0 = Math.round(x / L) - 6, j0 = Math.round(z / L) - 6;
    let best = Infinity, bi = 0, bj = 0;
    for (let a = 0; a <= 12; a++) {
      const i = i0 + a;
      for (let b = 0; b <= 12; b++) {
        const j = j0 + b;
        if (!RG.isJunction(i, j)) continue;
        const dx = x - i * L, dz = z - j * L;
        const d2 = dx * dx + dz * dz;
        if (d2 <= best) { best = d2; bi = i; bj = j; }
      }
    }
    return { i: bi, j: bj };
  }
  function bruteStreet(x, z) {
    let bxD = Infinity, bxI = 0, bxJ = 0, bzD = Infinity, bzI = 0, bzJ = 0;
    const xi0 = Math.round(x / L) - 6, xj0 = Math.floor(z / L) - 6;
    for (let a = 0; a <= 12; a++) {
      const i = xi0 + a;
      for (let b = 0; b <= 12; b++) {
        const j = xj0 + b;
        if (!RG.segX(i, j)) continue;
        const lat = x - i * L, g = gap(z, j * L);
        const d2 = lat * lat + g * g;
        if (d2 <= bxD) { bxD = d2; bxI = i; bxJ = j; }
      }
    }
    const zi0 = Math.floor(x / L) - 6, zj0 = Math.round(z / L) - 6;
    for (let a = 0; a <= 12; a++) {
      const i = zi0 + a;
      for (let b = 0; b <= 12; b++) {
        const j = zj0 + b;
        if (!RG.segZ(i, j)) continue;
        const lat = z - j * L, g = gap(x, i * L);
        const d2 = lat * lat + g * g;
        if (d2 <= bzD) { bzD = d2; bzI = i; bzJ = j; }
      }
    }
    const clamp = (v, lo) => (v < lo ? lo : (v > lo + L ? lo + L : v));
    if (bzD < bxD) return { alongX: true, i: bzI, j: bzJ, x: clamp(x, bzI * L), z: bzJ * L, dist: Math.sqrt(bzD) };
    return { alongX: false, i: bxI, j: bxJ, x: bxI * L, z: clamp(z, bxJ * L), dist: Math.sqrt(bxD) };
  }

  function refSnap(x, z, angle, st) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return { dir: nearestDir(angle), lane: 0, node: { i: 0, j: 0 } };
    const fx = Math.sin(angle), fz = Math.cos(angle);
    const J = bruteJunction(x, z);
    let dir = null, si = 0, sj = 0, cx = 0, cz = 0;
    if (Math.abs(x - J.i * L) <= HALF && Math.abs(z - J.j * L) <= HALF) {
      let bd = -Infinity;
      for (const d of DIRS) { if (!RG.hasArm(J.i, J.j, d[0], d[1])) continue; const s = d[0] * fx + d[1] * fz; if (dir === null || s > bd) { dir = d; bd = s; } }
      si = J.i; sj = J.j; cx = J.i * L; cz = J.j * L;
      if (st) st.box++;
    }
    if (dir === null) {
      const s = bruteStreet(x, z);
      if (s.alongX) { const e = !(fx < 0); dir = e ? DIRS[0] : DIRS[1]; si = e ? s.i : s.i + 1; sj = s.j; }
      else { const n = !(fz < 0); dir = n ? DIRS[2] : DIRS[3]; si = s.i; sj = n ? s.j : s.j + 1; }
      cx = s.x; cz = s.z;
    }
    let i = si, j = sj, run = 0;
    for (let k = 0; k < 12; k++) {
      if (!RG.hasArm(i, j, dir[0], dir[1])) break;
      i += dir[0]; j += dir[1];
      run++;
      if (RG.isJunction(i, j)) {
        if (st && run > 1) st.multi++;
        if ((i * L - x) * dir[0] + (j * L - z) * dir[1] > HALF) break;
        if (st) st.second++;
        run = 0;
      }
    }
    if ((i * L - x) * dir[0] + (j * L - z) * dir[1] <= HALF && !RG.hasArm(i, j, dir[0], dir[1])) {
      let nd = null, bd = -Infinity;
      for (const d of DIRS) { if (!RG.hasArm(i, j, d[0], d[1])) continue; const s = d[0] * fx + d[1] * fz; if (nd === null || s > bd) { nd = d; bd = s; } }
      if (nd === null) return { dir: nearestDir(angle), lane: 0, node: { i: 0, j: 0 } };
      dir = nd; cx = i * L; cz = j * L;
      if (st) st.turn++;
      for (let k = 0; k < 12; k++) {
        if (!RG.hasArm(i, j, dir[0], dir[1])) break;
        i += dir[0]; j += dir[1];
        if (RG.isJunction(i, j)) break;
      }
    }
    const lat = (x - cx) * -dir[1] + (z - cz) * dir[0];
    return { dir, lane: Math.abs(lat + CONFIG.LANE_INNER) <= Math.abs(lat + CONFIG.LANE_OUTER) ? 0 : 1, node: { i, j } };
  }

  function snapProblem(g, x, z, a, ref) {
    if (DIRS.indexOf(g.dir) < 0) return 'dir is not a DIRS element';
    if (g.lane !== 0 && g.lane !== 1) return `lane ${g.lane}`;
    const n = g.node;
    if (!RG.isJunction(n.i, n.j)) return `node (${n.i}, ${n.j}) is not a junction`;
    if (!RG.hasArm(n.i, n.j, -g.dir[0], -g.dir[1])) return `node (${n.i}, ${n.j}) has no arm back along [${g.dir}]`;
    if (Math.abs(x) <= 1e7 && Math.abs(z) <= 1e7) {
      const ahead = (n.i * L - x) * g.dir[0] + (n.j * L - z) * g.dir[1];
      if (!(ahead > HALF)) return `node (${n.i}, ${n.j}) is ${ahead} ahead, not above HALF`;
    }
    if (g.dir !== ref.dir || g.lane !== ref.lane || n.i !== ref.node.i || n.j !== ref.node.j) {
      return `got dir [${g.dir}] lane ${g.lane} node (${n.i}, ${n.j}), reference dir [${ref.dir}] lane ${ref.lane} node (${ref.node.i}, ${ref.node.j})`;
    }
    return '';
  }

  function frozenUniformSnap(x, z, angle) {
    const fx = Math.sin(angle), fz = Math.cos(angle);
    let dir = DIRS[0], bd = -Infinity;
    for (const d of DIRS) {
      const s = d[0] * fx + d[1] * fz;
      if (s > bd) { bd = s; dir = d; }
    }
    const cx = Math.round(x / CONFIG.CHUNK) * CONFIG.CHUNK;
    const cz = Math.round(z / CONFIG.CHUNK) * CONFIG.CHUNK;
    const rx = -dir[1], rz = dir[0];
    const lat = (x - cx) * rx + (z - cz) * rz;
    const lane = Math.abs(lat + CONFIG.LANE_INNER) <= Math.abs(lat + CONFIG.LANE_OUTER) ? 0 : 1;
    const ahead = (cx - x) * dir[0] + (cz - z) * dir[1];
    const step = ahead > CONFIG.ROAD_W / 2 ? 0 : 1;
    return {
      dir,
      lane,
      node: {
        i: Math.round(cx / CONFIG.CHUNK) + dir[0] * step,
        j: Math.round(cz / CONFIG.CHUNK) + dir[1] * step,
      },
    };
  }

  function blocksIn(lo, hi) {
    const n = hi - lo;
    const idx = (i, j) => (i - lo) * n + (j - lo);
    const comp = new Int32Array(n * n).fill(-1);
    const blocks = [];
    let nc = 0;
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
        if (w * d !== cnt) throw new Error(`component at (${i0},${j0}) is not a rectangle: ${w}x${d} vs ${cnt} squares`);
        if (mi !== lo && Mi !== hi - 1 && mj !== lo && Mj !== hi - 1) blocks.push({ x0: mi, x1: Mi + 1, z0: mj, z1: Mj + 1, w, d });
        nc++;
      }
    }
    return blocks;
  }

  const EG_SPECIAL = [0, -0, 1e-12, -1e-12, NaN, Infinity, -Infinity, 1e6, -1e6, 1e15, -1e15, Number.MAX_SAFE_INTEGER];

  const POSE = { x: [], z: [], a: [], ref: [] };
  const STATS = { box: 0, second: 0, multi: 0, turn: 0 };
  function newTally() { return { n: 0, bad: 0, first: '' }; }
  function probe(tally, x, z, a, keep, expectNode) {
    const ref = refSnap(x, z, a, STATS);
    if (keep) { POSE.x.push(x); POSE.z.push(z); POSE.a.push(a); POSE.ref.push(ref); }
    const g = snapToGrid(x, z, a);
    tally.n++;
    let why = snapProblem(g, x, z, a, ref);
    if (!why && expectNode && (g.node.i !== expectNode[0] || g.node.j !== expectNode[1])) {
      why = `expected node (${expectNode[0]}, ${expectNode[1]}), got (${g.node.i}, ${g.node.j})`;
    }
    if (why) {
      if (!tally.bad) tally.first = `(${show(x)}, ${show(z)}, ${show(a)}): ${why}`;
      tally.bad++;
    }
  }

  test('e1', 'cells: 1e5 random on-road poses', () => {
    const rnd = mulberry32(111);
    const tally = newTally();
    const before = { box: STATS.box, second: STATS.second, multi: STATS.multi, turn: STATS.turn };
    let kept = 0, tries = 0;
    while (kept < 100000 && tries < 2000000) {
      tries++;
      const x = (rnd() - 0.5) * 80 * L;
      const z = (rnd() - 0.5) * 80 * L;
      const a = (rnd() - 0.5) * 4 * Math.PI;
      if (!bruteOnRoad(x, z, 0)) continue;
      kept++;
      probe(tally, x, z, a, true, null);
    }
    expect(kept === 100000, `only ${kept} on-road poses in ${tries} tries`);
    expect(tally.bad === 0, `${tally.bad} of ${tally.n} poses have problems, first ${tally.first}`);
    return `${tally.n} poses, 0 problems; in-box path ${STATS.box - before.box}, second step ${STATS.second - before.second}, multi-node stepNode ${STATS.multi - before.multi}, T-head turns ${STATS.turn - before.turn}`;
  });

  test('e2', 'cells: poses inside junction boxes', () => {
    const rnd = mulberry32(222);
    const tally = newTally();
    const turnsBefore = STATS.turn;
    let junctions = 0, tBoxes = 0;
    for (let i = -25; i <= 25; i++) {
      for (let j = -25; j <= 25; j++) {
        if (!RG.isJunction(i, j)) continue;
        junctions++;
        if (RG.nodeDegree(i, j) === 3) tBoxes++;
        const offs = [[HALF, 0], [-HALF, 0], [0, HALF], [0, -HALF], [HALF, HALF], [HALF, -HALF], [-HALF, HALF], [-HALF, -HALF]];
        for (let n = 0; n < 6; n++) offs.push([(rnd() * 2 - 1) * HALF, (rnd() * 2 - 1) * HALF]);
        const angles = [0, Math.PI / 2, Math.PI, -Math.PI / 2, Math.PI / 4, -Math.PI / 4, 3 * Math.PI / 4, -3 * Math.PI / 4, NaN, (rnd() - 0.5) * 4 * Math.PI];
        for (const o of offs) for (const a of angles) probe(tally, i * L + o[0], j * L + o[1], a, true, null);
      }
    }
    expect(tally.bad === 0, `${tally.bad} of ${tally.n} poses have problems, first ${tally.first}`);
    return `${junctions} junction boxes (${tBoxes} T), ${tally.n} poses, 0 problems, T-head turns ${STATS.turn - turnsBefore}`;
  });

  test('e3', 'cells: T approaches and frame-break ends', () => {
    const tally = newTally();
    let ts = 0, tPoses = 0, breaks = 0, breakPoses = 0;
    for (let i = -30; i <= 30; i++) {
      for (let j = -30; j <= 30; j++) {
        if (RG.nodeDegree(i, j) !== 3) continue;
        ts++;
        for (const d of DIRS) {
          if (!RG.hasArm(i, j, d[0], d[1])) continue;
          for (const along of [14, 20, 40, 79]) {
            for (const lat of [3.45, -3.45, 10.35, -10.35]) {
              const x = i * L + d[0] * along - d[1] * lat;
              const z = j * L + d[1] * along + d[0] * lat;
              for (const sgn of [-1, 1]) {
                probe(tally, x, z, Math.atan2(sgn * d[0], sgn * d[1]), true, null);
                tPoses++;
              }
            }
          }
        }
      }
    }
    for (let i = -60; i <= 60; i++) {
      for (let j = -60; j <= 60; j++) {
        if ((((i % 3) + 3) % 3) === 0 && !RG.segX(i, j)) {
          breaks++;
          for (const along of [14, 30, 60]) { probe(tally, i * L, j * L - along, 0, true, [i, j]); breakPoses++; }
        }
        if ((((j % 3) + 3) % 3) === 0 && !RG.segZ(i, j)) {
          breaks++;
          for (const along of [14, 30, 60]) { probe(tally, i * L - along, j * L, Math.PI / 2, true, [i, j]); breakPoses++; }
        }
      }
    }
    expect(ts >= 50, `only ${ts} T junctions`);
    expect(breaks > 0, 'no absent frame segment in the window');
    expect(tally.bad === 0, `${tally.bad} of ${tally.n} poses have problems, first ${tally.first}`);
    return `${ts} Ts, ${tPoses} approach poses; ${breaks} frame breaks, ${breakPoses} end poses; 0 problems`;
  });

  test('e4', 'cells: off-road poses, including deep in merged blocks', () => {
    const rnd = mulberry32(444);
    const tally = newTally();
    const turnsBefore = STATS.turn;
    let off = 0, tries = 0;
    while (off < 20000 && tries < 2000000) {
      tries++;
      const x = (rnd() - 0.5) * 80 * L;
      const z = (rnd() - 0.5) * 80 * L;
      const a = (rnd() - 0.5) * 4 * Math.PI;
      if (bruteOnRoad(x, z, 0)) continue;
      off++;
      probe(tally, x, z, a, false, null);
    }
    expect(off === 20000, `only ${off} off-road poses in ${tries} tries`);
    const big = blocksIn(-64, 64).filter(B => B.w >= 2 && B.d >= 2);
    expect(big.length > 0, 'no flood-fill block of at least 2x2');
    for (let n = 0; n < 5000; n++) {
      const B = big[Math.floor(rnd() * big.length)];
      const x = B.x0 * L + rnd() * (B.x1 - B.x0) * L;
      const z = B.z0 * L + rnd() * (B.z1 - B.z0) * L;
      const a = (rnd() - 0.5) * 4 * Math.PI;
      probe(tally, x, z, a, false, null);
    }
    expect(tally.bad === 0, `${tally.bad} of ${tally.n} poses have problems, first ${tally.first}`);
    return `${tally.n} poses (20000 off-road, 5000 inside ${big.length} blocks of at least 2x2), 0 problems, T-head turns ${STATS.turn - turnsBefore}`;
  });

  test('e5', "cells: '+' junctions whose 4 neighbours are junctions agree numerically (===) with the uniform formula", () => {
    const areas = [];
    for (let i = -60; i <= 60; i++) {
      for (let j = -60; j <= 60; j++) {
        if (RG.armsAt(i, j) === 15 && RG.isJunction(i + 1, j) && RG.isJunction(i - 1, j) && RG.isJunction(i, j + 1) && RG.isJunction(i, j - 1)) areas.push([i, j]);
      }
    }
    expect(areas.length >= 100, `only ${areas.length} qualifying '+' areas in [-60, 60]^2`);
    const rnd = mulberry32(555);
    const maxTilt = 40 * Math.PI / 180;
    let poses = 0, bad = 0, first = '';
    function check(x, z, a) {
      const g = snapToGrid(x, z, a), f = frozenUniformSnap(x, z, a);
      poses++;
      if (g.dir !== f.dir || g.lane !== f.lane || g.node.i !== f.node.i || g.node.j !== f.node.j) {
        if (!bad) first = `(${show(x)}, ${show(z)}, ${show(a)}): cells dir [${g.dir}] lane ${g.lane} node (${g.node.i}, ${g.node.j}) vs uniform dir [${f.dir}] lane ${f.lane} node (${f.node.i}, ${f.node.j})`;
        bad++;
      }
    }
    for (const [i, j] of areas.slice(0, 1500)) {
      for (let n = 0; n < 8; n++) check(i * L + (rnd() * 2 - 1) * HALF, j * L + (rnd() * 2 - 1) * HALF, (rnd() - 0.5) * 4 * Math.PI);
      for (const d of DIRS) {
        for (let n = 0; n < 6; n++) {
          const s = HALF + 1e-6 + rnd() * (L - 2 * HALF - 2e-6);
          const lat = (rnd() * 2 - 1) * (HALF - 0.01);
          const sgn = rnd() < 0.5 ? 1 : -1;
          const a = Math.atan2(sgn * d[0], sgn * d[1]) + (rnd() * 2 - 1) * maxTilt;
          check(i * L + d[0] * s - d[1] * lat, j * L + d[1] * s + d[0] * lat, a);
        }
      }
    }
    expect(bad === 0, `${bad} of ${poses} poses differ from the uniform formula, first ${first}`);
    return `${areas.length} qualifying '+' areas (${Math.min(areas.length, 1500)} used), ${poses} poses, all ===`;
  });

  test('e6', 'cells: special values', () => {
    const SP = EG_SPECIAL.concat([1e300, -1e300]);
    let n = 0, nonFinite = 0, finiteJunction = 0;
    for (const x of SP) {
      for (const z of SP) {
        for (const a of [0, NaN, Infinity]) {
          const g = snapToGrid(x, z, a);
          n++;
          expect(DIRS.indexOf(g.dir) >= 0, `(${show(x)}, ${show(z)}, ${a}): dir is not a DIRS element`);
          expect(g.lane === 0 || g.lane === 1, `(${show(x)}, ${show(z)}, ${a}): lane ${g.lane}`);
          expect(typeof g.node.i === 'number' && typeof g.node.j === 'number', `(${show(x)}, ${show(z)}, ${a}): node is not numeric`);
          if (!Number.isFinite(x) || !Number.isFinite(z)) {
            expect(g.dir === nearestDir(a) && g.lane === 0 && g.node.i === 0 && g.node.j === 0, `(${show(x)}, ${show(z)}, ${a}): not the fallback`);
            nonFinite++;
          } else if (Math.abs(x) <= 1e15 && Math.abs(z) <= 1e15) {
            expect(RG.isJunction(g.node.i, g.node.j), `(${show(x)}, ${show(z)}, ${a}): node (${g.node.i}, ${g.node.j}) is not a junction`);
            finiteJunction++;
          }
        }
      }
    }
    return `${n} calls: ${nonFinite} fallbacks, ${finiteJunction} finite poses with a junction node`;
  });

  test('f', 'mutation self-tests: a uniform-rounding body and a raw step fail the cells checks', () => {
    const tmp = { i: 0, j: 0 };
    function s1(x, z, angle) {
      const dir = nearestDir(angle);
      const cx = Math.round(x / L) * L;
      const cz = Math.round(z / L) * L;
      const rx = -dir[1], rz = dir[0];
      const lat = (x - cx) * rx + (z - cz) * rz;
      const lane = Math.abs(lat + CONFIG.LANE_INNER) <= Math.abs(lat + CONFIG.LANE_OUTER) ? 0 : 1;
      const ahead = (cx - x) * dir[0] + (cz - z) * dir[1];
      const step = ahead > CONFIG.ROAD_W / 2 ? 0 : 1;
      return {
        dir,
        lane,
        node: {
          i: Math.round(cx / L) + dir[0] * step,
          j: Math.round(cz / L) + dir[1] * step,
        },
      };
    }
    function s2(x, z, angle) {
      const dir = nearestDir(angle);
      const J = RG.nearestJunction(x, z, tmp);
      return { dir, lane: 0, node: { i: J.i + dir[0], j: J.j + dir[1] } };
    }
    expect(POSE.x.length > 0, 'no stored poses from e1-e3');
    const notes = [];
    for (const [name, fn] of [['S1 uniform-rounding body', s1], ['S2 raw step', s2]]) {
      let fail = 0, first = '';
      for (let n = 0; n < POSE.x.length; n++) {
        const why = snapProblem(fn(POSE.x[n], POSE.z[n], POSE.a[n]), POSE.x[n], POSE.z[n], POSE.a[n], POSE.ref[n]);
        if (why) {
          if (!fail) first = `(${show(POSE.x[n])}, ${show(POSE.z[n])}, ${show(POSE.a[n])}): ${why}`;
          fail++;
        }
      }
      expect(fail > 0, `${name} passed all ${POSE.x.length} cells poses`);
      notes.push(`${name}: ${fail} of ${POSE.x.length} fail (first ${first})`);
    }
    return notes.join('; ');
  });

  test('t', 'timing (report only)', () => {
    const N = 200000;
    const TX = new Float64Array(N), TZ = new Float64Array(N), TA = new Float64Array(N);
    const rnd = mulberry32(8642);
    for (let k = 0; k < N; k++) {
      TX[k] = (rnd() - 0.5) * 80 * L;
      TZ[k] = (rnd() - 0.5) * 80 * L;
      TA[k] = (rnd() - 0.5) * 4 * Math.PI;
    }
    let sink = 0;
    function run(c) {
      let s = 0;
      for (let k = 0; k < c; k++) s += snapToGrid(TX[k], TZ[k], TA[k]).lane;
      sink += s;
    }
    run(N);
    let best = Infinity;
    for (let rep = 0; rep < 3; rep++) {
      const t0 = process.hrtime.bigint();
      run(N);
      best = Math.min(best, Number(process.hrtime.bigint() - t0) / N);
    }
    console.log(`      snapToGrid cells ${best.toFixed(1)} ns`);
    return `snapToGrid cells ${best.toFixed(1)} ns (sink ${sink})`;
  });

  console.log(failures ? `\nFAIL: ${failures} of ${executed} tests failed` : `\nPASS: all ${executed} tests passed`);
  process.exit(failures ? 1 : 0);
}).catch(e => { console.log('FAIL: ' + (e && e.stack || e)); process.exit(1); });
