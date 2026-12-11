const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..', '..');

const stubs = {
  name: 'stubs',
  setup(b) {
    b.onResolve({ filter: /\.service$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
      contents: 'export class AudioService {} export class CityService {} export class GraphicsService {} export class VehicleFactoryService {}',
      loader: 'js',
    }));
  },
};

function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let failures = 0;
function test(id, name, fn) {
  let detail = '';
  let ok = false;
  try { detail = fn() || ''; ok = true; } catch (e) { detail = e && e.message ? e.message : String(e); }
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${String(id).padEnd(4)} ${name}${detail ? '  - ' + detail : ''}`);
}
function expect(cond, msg) { if (!cond) throw new Error(msg); }

(async () => {
  const r = await esbuild.build({
    stdin: {
      contents:
        "export { RouteFields, walkToJunction, edgeTo, resetEdgeCache } from './src/app/services/police/route-field';\n" +
        "export * as RG from './src/app/models/road-grid'; export { CONFIG } from './src/app/models/constants';\n" +
        "export * as GN from './src/app/models/grid-nav';\n",
      resolveDir: ROOT, loader: 'ts',
    },
    bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'error', plugins: [stubs],
    tsconfig: path.join(ROOT, 'tsconfig.app.json'),
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', r.outputFiles[0].text)(mod, mod.exports, require);
  const { RouteFields, walkToJunction, edgeTo, resetEdgeCache, RG, CONFIG, GN } = mod.exports;
  const { DIRS } = GN;
  const R = CONFIG.COP_FIELD_RADIUS;
  const W = 2 * R + 1;
  const L = CONFIG.CHUNK;
  const tmp = { i: 0, j: 0 };
  const CENTERS = [{ x: -80, z: -80 }, { x: -236.55, z: -55 }];

  const isNode = (i, j) => RG.isJunction(i, j) || RG.nodeDegree(i, j) === 1;
  const inBox = (g, i, j) => Math.abs(i - g.i) <= R && Math.abs(j - g.j) <= R;
  const at = (g, i, j) => (i - g.i + R) * W + (j - g.j + R);

  function bruteForce(g) {
    const dist = new Float64Array(W * W).fill(Infinity);
    const edges = [];
    for (let i = g.i - R; i <= g.i + R; i++) {
      for (let j = g.j - R; j <= g.j + R; j++) {
        if (!isNode(i, j) && !(i === g.i && j === g.j)) continue;
        for (const d of DIRS) {
          const len = walkToJunction(i, j, d[0], d[1], tmp);
          if (len < 0 || !inBox(g, tmp.i, tmp.j)) continue;
          edges.push([at(g, tmp.i, tmp.j), at(g, i, j), len]);
        }
      }
    }
    dist[at(g, g.i, g.j)] = 0;
    for (let changed = true; changed;) {
      changed = false;
      for (const [from, to, len] of edges) {
        if (dist[from] + len < dist[to]) { dist[to] = dist[from] + len; changed = true; }
      }
    }
    return dist;
  }

  function randomGoal(rnd) {
    const c = CENTERS[Math.floor(rnd() * CENTERS.length)];
    const x = c.x + (rnd() - 0.5) * 16 * L, z = c.z + (rnd() - 0.5) * 16 * L;
    const g = { i: 0, j: 0 };
    RG.nearestJunction(x, z, g);
    return g;
  }

  function nodesOf(g) {
    const out = [];
    for (let i = g.i - R; i <= g.i + R; i++) for (let j = g.j - R; j <= g.j + R; j++) if (isNode(i, j)) out.push({ i, j });
    return out;
  }

  function settle(f, g) {
    for (let n = 0; n < 2000; n++) {
      f.beginFrame();
      if (!Number.isNaN(f.distFrom(g.i, g.j, g.i, g.j))) return n;
    }
    throw new Error(`field ${g.i},${g.j} never completed`);
  }

  const fields = new RouteFields();

  test('F1', 'field distances and next hops equal brute-force Dijkstra on 300 random goals', () => {
    const rnd = mulberry32(0xf1e1d);
    let hops = 0, finite = 0;
    for (let n = 0; n < 300; n++) {
      const g = randomGoal(rnd);
      const ref = bruteForce(g);
      const nodes = nodesOf(g);
      settle(fields, g);
      for (let k = 0; k < 6; k++) {
        const q = nodes[Math.floor(rnd() * nodes.length)];
        const want = ref[at(g, q.i, q.j)];
        const got = fields.distFrom(g.i, g.j, q.i, q.j);
        expect(got === want, `goal ${g.i},${g.j} node ${q.i},${q.j}: field ${got} vs brute ${want}`);
        if (want === Infinity || want === 0) continue;
        finite++;
        const d = fields.dirAt(g.i, g.j, q.i, q.j);
        expect(d >= 0 && d < 4, `goal ${g.i},${g.j} node ${q.i},${q.j}: no exit`);
        const len = walkToJunction(q.i, q.j, DIRS[d][0], DIRS[d][1], tmp);
        expect(len > 0, `goal ${g.i},${g.j} node ${q.i},${q.j}: exit ${d} has no arm`);
        expect(len + ref[at(g, tmp.i, tmp.j)] === want, `goal ${g.i},${g.j} node ${q.i},${q.j}: exit ${d} is not optimal`);
        hops++;
      }
    }
    expect(finite > 300, `too few reachable queries (${finite})`);
    return `${hops} next hops optimal`;
  });

  test('F2', 'following dirAt from every reachable node reaches the goal with exactly the shortest cost', () => {
    const rnd = mulberry32(0xf2e2d);
    let walked = 0;
    for (let n = 0; n < 12; n++) {
      const g = randomGoal(rnd);
      settle(fields, g);
      for (const q of nodesOf(g)) {
        const total = fields.distFrom(g.i, g.j, q.i, q.j);
        if (total === Infinity) continue;
        let ci = q.i, cj = q.j, cost = 0, guard = 0;
        while (!(ci === g.i && cj === g.j)) {
          expect(guard++ < W * W, `goal ${g.i},${g.j} node ${q.i},${q.j}: loop`);
          const d = fields.dirAt(g.i, g.j, ci, cj);
          expect(d >= 0 && d < 4, `goal ${g.i},${g.j} node ${ci},${cj}: dead route`);
          const len = walkToJunction(ci, cj, DIRS[d][0], DIRS[d][1], tmp);
          expect(len > 0, `goal ${g.i},${g.j} node ${ci},${cj}: exit ${d} has no arm`);
          cost += len;
          ci = tmp.i;
          cj = tmp.j;
        }
        expect(cost === total, `goal ${g.i},${g.j} node ${q.i},${q.j}: cost ${cost} vs ${total}`);
        walked++;
      }
    }
    expect(walked > 500, `too few routes walked (${walked})`);
    return `${walked} routes`;
  });

  test('F3', 'every dirAt exit has an arm', () => {
    const rnd = mulberry32(0xf3e3d);
    let checked = 0;
    for (let n = 0; n < 12; n++) {
      const g = randomGoal(rnd);
      settle(fields, g);
      for (let i = g.i - R; i <= g.i + R; i++) {
        for (let j = g.j - R; j <= g.j + R; j++) {
          fields.distFrom(g.i, g.j, i, j);
          const d = fields.dirAt(g.i, g.j, i, j);
          if (d < 0) continue;
          expect(RG.hasArm(i, j, DIRS[d][0], DIRS[d][1]), `goal ${g.i},${g.j} node ${i},${j}: absent arm ${d}`);
          checked++;
        }
      }
    }
    return `${checked} exits`;
  });

  test('F4', 'same input gives the same field', () => {
    const rnd = mulberry32(0xf4e4d);
    for (let n = 0; n < 8; n++) {
      const g = randomGoal(rnd);
      const a = new RouteFields(), b = new RouteFields();
      settle(a, g);
      settle(b, g);
      for (let i = g.i - R; i <= g.i + R; i++) {
        for (let j = g.j - R; j <= g.j + R; j++) {
          expect(a.distFrom(g.i, g.j, i, j) === b.distFrom(g.i, g.j, i, j), `dist differs at ${i},${j}`);
          expect(a.dirAt(g.i, g.j, i, j) === b.dirAt(g.i, g.j, i, j), `dir differs at ${i},${j}`);
        }
      }
    }
  });

  test('F5', 'a build is sliced, one slice per frame, NaN while pending, and does not restart on repeated queries', () => {
    const f = new RouteFields();
    const goals = [[-80, -80], [-236.55, -55], [400, 400]].map(([x, z]) => {
      const g = { i: 0, j: 0 };
      RG.nearestJunction(x, z, g);
      return g;
    });
    f.beginFrame();
    for (const g of goals) expect(Number.isNaN(f.distFrom(g.i, g.j, g.i, g.j)), 'pending field answered');
    expect(Number.isNaN(f.distFrom(goals[0].i, goals[0].j, goals[0].i, goals[0].j)), 'repeated query answered');
    for (let n = 1; n <= 3; n++) {
      f.beginFrame();
      for (const g of goals) f.distFrom(g.i, g.j, g.i, g.j);
      expect(f.stats.slices === n, `slices ${f.stats.slices} after ${n} frames`);
    }
    let frames = 3;
    while (f.stats.builds < 3 && frames < 2000) {
      f.beginFrame();
      for (const g of goals) f.distFrom(g.i, g.j, g.i, g.j);
      frames++;
    }
    expect(f.stats.builds === 3, `builds ${f.stats.builds}`);
    expect(f.stats.slices === frames, `slices ${f.stats.slices} vs frames ${frames}`);
    expect(f.stats.buildLatencyFramesMax > 1, 'build completed without slicing');
    for (const g of goals) expect(!Number.isNaN(f.distFrom(g.i, g.j, g.i, g.j)), 'completed field refused');
    return `3 fields in ${frames} frames, latency avg ${f.stats.buildLatencyFramesAvg.toFixed(1)} max ${f.stats.buildLatencyFramesMax}`;
  });

  test('F6', 'the edge cache returns exactly what an uncached walk returns', () => {
    const rnd = mulberry32(0xf6e6d);
    const a = { i: 0, j: 0 }, b = { i: 0, j: 0 };
    let checked = 0;
    for (let pass = 0; pass < 2; pass++) {
      const r2 = mulberry32(0xf6e6d);
      for (let n = 0; n < 4000; n++) {
        const i = Math.floor((r2() - 0.5) * 120), j = Math.floor((r2() - 0.5) * 120), d = Math.floor(r2() * 4);
        const la = edgeTo(i, j, d, a);
        const lb = walkToJunction(i, j, DIRS[d][0], DIRS[d][1], b);
        expect(la === lb && a.i === b.i && a.j === b.j, `edge ${i},${j},${d}: ${la} ${a.i},${a.j} vs ${lb} ${b.i},${b.j}`);
        checked++;
      }
    }
    return `${checked} edges`;
  });

  test('F7', 'slice cost in CPU ms (cold cache and warm cache) and frames per build', () => {
    const pts = [{ x: -80, z: -80 }, { x: -236.55, z: -55 }];
    const f = new RouteFields();
    const out = [];
    for (const label of ['cold', 'warm']) {
      const times = [];
      let frames = 0, builds = 0;
      for (let n = 0; n < 60; n++) {
        const pt = pts[n % 2];
        if (label === 'cold') resetEdgeCache();
        const g = { i: 0, j: 0 };
        RG.nearestJunction(pt.x + ((n >> 1) % 8 - 4) * L, pt.z + (((n >> 1) >> 3) % 4 - 2) * L, g);
        f.beginFrame();
        f.distFrom(g.i, g.j, g.i, g.j);
        for (let k = 0; k < 2000; k++) {
          const c0 = process.cpuUsage();
          f.beginFrame();
          const c1 = process.cpuUsage(c0);
          times.push((c1.user + c1.system) / 1000);
          frames++;
          if (!Number.isNaN(f.distFrom(g.i, g.j, g.i, g.j))) break;
        }
        builds++;
      }
      times.sort((x, y) => x - y);
      const avg = times.reduce((x, y) => x + y, 0) / times.length;
      out.push(`${label} slice avg ${avg.toFixed(2)} p95 ${times[Math.floor(times.length * 0.95)].toFixed(2)} max ${times[times.length - 1].toFixed(2)} ms, ${(frames / builds).toFixed(1)} frames/build`);
    }
    return out.join(' | ');
  });

  console.log(failures === 0 ? 'SUMMARY PASS' : `SUMMARY FAIL ${failures}`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
