const path = require('path');
const { execFileSync } = require('child_process');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..', '..');
const POLICE = path.join(ROOT, 'src/app/services/police');
const PIN = '361e9c0';

function git(args) {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (e) {
    return null;
  }
}
const pinned = (name) => git(['show', `${PIN}:src/app/services/police/${name}.ts`]);

const MISSING = "const boom = () => { throw new Error('missing pin'); };\n" +
  'export class CopSpawner { constructor() { boom(); } }\n';
const orMissing = (s) => (s === null ? MISSING : s);
const RG_UNIFORM = "export * from '../../models/road-grid';\n" +
  "import { ROAD_LINE } from '../../models/road-grid';\n" +
  'export const isRoadX = () => true;\n' +
  'export const isRoadZ = () => true;\n' +
  'export const isRoadNode = () => true;\n' +
  'export const nearestRoadX = (v) => Math.round(v / ROAD_LINE) * ROAD_LINE;\n' +
  'export const nearestRoadZ = (v) => Math.round(v / ROAD_LINE) * ROAD_LINE;\n' +
  'export const roadNodeI = (v) => Math.round(v / ROAD_LINE);\n' +
  'export const roadNodeJ = (v) => Math.round(v / ROAD_LINE);\n' +
  'export const stepNodeI = (i, d) => i + d;\n' +
  'export const stepNodeJ = (j, d) => j + d;\n' +
  'export const walkNodeI = (i, d, k) => i + d * k;\n' +
  'export const walkNodeJ = (j, d, k) => j + d * k;\n' +
  "export const roadPattern = () => 'uniform';\n" +
  'export function nearestStreetPoint(x, z, out) {\n' +
  '  const lx = nearestRoadX(x), lz = nearestRoadZ(z);\n' +
  '  if (Math.abs(z - lz) < Math.abs(x - lx)) { out.x = x; out.z = lz; out.alongX = true; }\n' +
  '  else { out.x = lx; out.z = z; out.alongX = false; }\n' +
  '  return out;\n' +
  '}\n';
const MODULES = {
  'virt:spawnPin': orMissing(pinned('spawn')),
  'virt:rgUniform': RG_UNIFORM,
};

const stubs = {
  name: 'stubs',
  setup(b) {
    b.onResolve({ filter: /\.service$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
      contents: 'export class AudioService {} export class CityService {} export class GraphicsService {} export class VehicleFactoryService {}',
      loader: 'js',
    }));
    b.onResolve({ filter: /models\/road-grid$/, namespace: 'virt' }, (a) => (
      a.importer === 'virt:rgUniform'
        ? { path: path.join(ROOT, 'src/app/models/road-grid.ts') }
        : { path: 'virt:rgUniform', namespace: 'virt' }));
    b.onResolve({ filter: /^virt:/ }, (a) => ({ path: a.path, namespace: 'virt' }));
    b.onLoad({ filter: /.*/, namespace: 'virt' }, (a) => ({ contents: MODULES[a.path], loader: 'ts', resolveDir: POLICE }));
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
const seedOf = (n) => (Math.imul(n + 1, 2654435761) ^ 0x9E3779B9) | 0;

let failures = 0;
let total = 0;
function test(id, name, fn) {
  let detail = '';
  let ok = false;
  try { detail = fn() || ''; ok = true; } catch (e) { detail = e && e.message ? e.message : String(e); }
  total++;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${String(id).padEnd(4)} ${name}${detail ? '  - ' + detail : ''}`);
}
function expect(cond, msg) { if (!cond) throw new Error(msg); }

function withRandom(seed, fn) {
  const orig = Math.random;
  const g = mulberry32(seed);
  let n = 0;
  Math.random = () => { n++; return g(); };
  try {
    const value = fn();
    return { value, calls: n };
  } finally {
    Math.random = orig;
  }
}

(async () => {
  const r = await esbuild.build({
    stdin: {
      contents:
        "export { CopSpawner } from './src/app/services/police/spawn';\n" +
        "export { CopDriver } from './src/app/services/police/driving';\n" +
        "export { PoliceSquad } from './src/app/services/police/squad';\n" +
        "export { CopFsm } from './src/app/services/police/fsm';\n" +
        "export { BrainStore } from './src/app/services/police/model';\n" +
        "export { CopSpawner as SpawnerPin } from 'virt:spawnPin';\n" +
        "export * as RG from './src/app/models/road-grid'; export { CONFIG } from './src/app/models/constants';\n" +
        "export * as GN from './src/app/models/grid-nav';\n" +
        "export * as THREE from 'three';\n",
      resolveDir: ROOT, loader: 'ts',
    },
    bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'error', plugins: [stubs],
    tsconfig: path.join(ROOT, 'tsconfig.app.json'),
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', r.outputFiles[0].text)(mod, mod.exports, require);
  const E = mod.exports;
  const { RG, GN, CONFIG, THREE, BrainStore } = E;
  const { DIRS } = GN;

  const L = CONFIG.CHUNK;
  const HALF = CONFIG.ROAD_W / 2;
  const N = 240;
  const WIN = 20;

  const pointOf = (rnd) => ({ x: (rnd() - 0.5) * 2 * WIN * L, z: (rnd() - 0.5) * 2 * WIN * L });
  const nodeOf = (rnd) => ({ i: Math.floor((rnd() - 0.5) * 2 * WIN), j: Math.floor((rnd() - 0.5) * 2 * WIN) });

  let vid = 0;
  function mkVeh(type, kind, x, z) {
    return {
      id: 'c' + (vid++), type, kind, alive: true, isBlock: false, role: 'police',
      pos: { x: x || 0, y: z || 0, set(a, b) { this.x = a; this.y = b; } },
      angle: 0, dir: null, node: null, lane: 0, corner: [1, 1], stun: 0, contact: 0,
      spec: { maxSpeed: 30, wid: 1.8 },
      respawn() {}, syncMesh() {},
    };
  }

  function mkSpawner(Cls) {
    const cops = [];
    const pool = [];
    const brains = new BrainStore();
    const perception = { anchor: { x: 0, y: 0 }, trailCold() { return false; } };
    const squad = { esc: { units: 99, extraUnits: 0 }, pickKind() { return 'chaser'; } };
    const vf = { lampMatTail: null, lampMatBrake: null, createMesh() {} };
    const sp = new Cls(vf, cops, pool, brains, perception, squad);
    sp.setScene({});
    return { sp, cops, pool, perception };
  }

  function spawnOnce(fx, anchor, n) {
    fx.cops.length = 0;
    fx.pool.length = 0;
    for (const t of ['interceptor']) fx.pool.push(mkVeh(t, ''));
    fx.perception.anchor.x = anchor.x;
    fx.perception.anchor.y = anchor.z;
    const player = { pos: { x: anchor.x, y: anchor.z } };
    const res = withRandom(seedOf(n), () => fx.sp.spawnNear(player, 3));
    return { cop: fx.cops.length ? fx.cops[0] : null, calls: res.calls };
  }

  const SP2 = { x: 0, z: 0, alongX: false, i: 0, j: 0, dist: 0 };
  function spawnIssues(c) {
    const out = [];
    const n = c.node, d = c.dir;
    if (!n || !d) return ['no node/dir'];
    if (!(RG.isJunction(n.i, n.j) || RG.nodeDegree(n.i, n.j) === 1)) out.push('dead node ' + n.i + ',' + n.j);
    if (!RG.hasArm(n.i, n.j, -d[0], -d[1])) out.push('absent arm behind node ' + n.i + ',' + n.j);
    const ni = Math.round(c.pos.x / L), nj = Math.round(c.pos.y / L);
    if (Math.hypot(c.pos.x - ni * L, c.pos.y - nj * L) <= HALF) out.push('inside a node box');
    const sp = RG.nearestStreetPoint2D(c.pos.x, c.pos.y, SP2);
    const lat = d[0] !== 0 ? c.pos.y - sp.z : c.pos.x - sp.x;
    const off = Math.min(Math.abs(Math.abs(lat) - CONFIG.LANE_INNER), Math.abs(Math.abs(lat) - CONFIG.LANE_OUTER));
    if (off > 0.6 || (d[0] !== 0) !== sp.alongX) out.push('not in a lane (lat ' + lat.toFixed(2) + ')');
    return out;
  }

  function mkDriver(Cls) { return new Cls(null, null, null, null, null, null, null, null, null, null, null, null); }
  function chooseOnce(drv, rnd) {
    const nd = nodeOf(rnd);
    const from = DIRS[Math.floor(rnd() * 4)];
    const tgt = pointOf(rnd);
    const allowU = rnd() < 0.5;
    const h = rnd() < 0.5 ? 0 : rnd() * Math.PI * 2;
    const b = { hash: Math.floor(rnd() * 1e6), jamT: rnd() < 0.3 ? 1 : 0, jamDx: DIRS[Math.floor(rnd() * 4)][0], jamDz: DIRS[Math.floor(rnd() * 4)][1] };
    const v = new THREE.Vector2(tgt.x, tgt.z);
    const dir = drv.chooseDir(b, nd.i, nd.j, from, v, allowU, h === 0 ? 0 : Math.sin(h), h === 0 ? 0 : Math.cos(h));
    return { nd, from, allowU, dir };
  }

  function mkSquad(Cls) {
    const brains = new BrainStore();
    return { sq: new Cls([], brains), brains };
  }
  function tasksOnce(fx, rnd, phase) {
    const pt = pointOf(rnd);
    const a = rnd() * Math.PI * 2, spd = 3 + rnd() * 40;
    const active = [mkVeh('interceptor', 'patrol', pt.x + 150, pt.z - 90), mkVeh('interceptor', 'chaser', pt.x - 200, pt.z + 40)];
    fx.sq.phase = phase;
    const tasks = fx.sq.planTasks(5, pt.x, pt.z, Math.sin(a) * spd, Math.cos(a) * spd, active);
    return { pt, tasks };
  }
  function swatOnce(fx, rnd) {
    const pt = pointOf(rnd);
    const a = rnd() * Math.PI * 2, spd = rnd() < 0.15 ? 1 : 3 + rnd() * 40;
    const units = [];
    for (let k = 0; k < 2; k++) {
      const c = mkVeh('swat', 'swat', pt.x + (rnd() - 0.5) * 900, pt.z + (rnd() - 0.5) * 900);
      fx.brains.reset(c);
      units.push(c);
    }
    fx.sq.planSwat(units, pt.x, pt.z, Math.sin(a) * spd, Math.cos(a) * spd);
    return { pt, goals: units.map((c) => { const b = fx.brains.of(c); return [b.hasGoal, b.goalX, b.goalZ]; }) };
  }

  function mkFsm(Cls, phase) {
    const brains = new BrainStore();
    const perception = { anchor: new THREE.Vector2(0, 0), inSafeHouse() { return false; } };
    const squad = { phase };
    const fsm = new Cls({ isOnRoad() { return true; } }, [], brains, perception, squad, {});
    return { fsm, brains, perception };
  }
  function targetOnce(fx, rnd, state, kind) {
    const pt = pointOf(rnd), an = pointOf(rnd);
    fx.perception.anchor.set(an.x, an.z);
    const c = mkVeh('interceptor', kind);
    c.corner = [rnd() < 0.5 ? 1 : -1, rnd() < 0.5 ? 1 : -1];
    c.pos.set(pt.x, pt.z);
    fx.brains.reset(c);
    const b = fx.brains.of(c);
    b.state = state;
    b.seenX = an.x; b.seenY = an.z; b.seenVx = (rnd() - 0.5) * 30; b.seenVy = (rnd() - 0.5) * 30; b.seenAge = rnd() * 12;
    b.hash = Math.floor(rnd() * 1e6);
    const out = new THREE.Vector2();
    const ctx = { player: { pos: { x: pt.x, y: pt.z } }, heat: rnd() < 0.5 ? 0.5 : 3 };
    fx.fsm.targetFor(c, ctx, out, b, 30);
    return [out.x, out.y];
  }

  const ANCHORS = [{ x: -80, z: -80 }];
  {
    const rnd = mulberry32(0x5eed1);
    for (let k = 0; k < 40; k++) ANCHORS.push({ x: -80 + (rnd() - 0.5) * 800, z: -80 + (rnd() - 0.5) * 800 });
  }

  test('P1', 'cells: spawn only in a lane on a present arm, never at a dead node / node box (and the pin does)', () => {
    const fx = mkSpawner(E.CopSpawner);
    const fp = mkSpawner(E.SpawnerPin);
    let spawned = 0, bad = 0, pinSpawned = 0, pinBad = 0, first = '';
    for (let n = 0; n < N; n++) {
      const anchor = ANCHORS[n % ANCHORS.length];
      const a = spawnOnce(fx, anchor, n);
      if (a.cop) {
        spawned++;
        const iss = spawnIssues(a.cop);
        if (iss.length) { bad++; if (!first) first = `${a.cop.pos.x.toFixed(1)},${a.cop.pos.y.toFixed(1)} ${iss.join('; ')}`; }
      }
      const b = spawnOnce(fp, anchor, n);
      if (b.cop) {
        pinSpawned++;
        if (spawnIssues(b.cop).length) pinBad++;
      }
    }
    const detail = `spawned ${spawned}/${N}, bad ${bad}; pin spawned ${pinSpawned}, pin bad ${pinBad}`;
    expect(spawned >= N / 2, `too few spawns (${detail})`);
    expect(bad === 0, `bad spawns: ${first} (${detail})`);
    expect(pinBad > 0, `the pinned spawner shows no violation, so this test cannot see the bug (${detail})`);
    return detail;
  });

  test('P2', 'cells: chooseDir never picks an absent arm and avoids the U-turn when another arm exists', () => {
    const drv = mkDriver(E.CopDriver);
    const rnd = mulberry32(0x5eed2);
    let checked = 0, uOnly = 0, first = '';
    for (let n = 0; n < N * 4; n++) {
      const s = chooseOnce(drv, rnd);
      const deg = RG.nodeDegree(s.nd.i, s.nd.j);
      if (deg === 0) continue;
      checked++;
      let bad = '';
      if (!RG.hasArm(s.nd.i, s.nd.j, s.dir[0], s.dir[1])) bad = 'absent arm';
      const others = DIRS.filter((d) => !(d[0] === -s.from[0] && d[1] === -s.from[1]) && RG.hasArm(s.nd.i, s.nd.j, d[0], d[1])).length;
      const isU = s.dir[0] === -s.from[0] && s.dir[1] === -s.from[1];
      if (!bad && isU && !s.allowU && others > 0) bad = 'U-turn with another arm available';
      if (!bad && isU && !s.allowU && others === 0) uOnly++;
      if (bad && !first) first = `${s.nd.i},${s.nd.j} from ${s.from} -> ${s.dir}: ${bad}`;
    }
    expect(checked > N, `too few nodes with arms (${checked})`);
    expect(first === '', first);
    return `checked ${checked}, dead-end U-turns ${uOnly}`;
  });

  test('P3', 'cells: squad plan goals are on the street, SWAT goals sit on real nodes', () => {
    const rnd = mulberry32(0x5eed3);
    const ft = mkSquad(E.PoliceSquad);
    const sp = { x: 0, z: 0, alongX: false, i: 0, j: 0, dist: 0 };
    let goals = 0, swat = 0, first = '';
    for (let n = 0; n < N; n++) {
      const t = tasksOnce(ft, rnd, n % 2 === 0 ? 'scatter' : 'hunt');
      for (const k of t.tasks) {
        if (!k.goal) continue;
        goals++;
        const d = RG.nearestStreetPoint2D(k.goal.i * L, k.goal.j * L, sp).dist;
        if (d > HALF && !first) first = `${k.kind} goal ${k.goal.i},${k.goal.j} is ${d.toFixed(1)} m off the street`;
        if (Number.isInteger(k.goal.i) && Number.isInteger(k.goal.j)) {
          if (!(RG.isJunction(k.goal.i, k.goal.j) || RG.nodeDegree(k.goal.i, k.goal.j) === 1) && !first) first = `${k.kind} goal ${k.goal.i},${k.goal.j} is not a real node`;
        }
      }
      const s = swatOnce(ft, rnd);
      for (const g of s.goals) {
        if (!g[0]) continue;
        swat++;
        const i = g[1] / L, j = g[2] / L;
        if (!(Number.isInteger(i) && Number.isInteger(j) && (RG.isJunction(i, j) || RG.nodeDegree(i, j) === 1)) && !first) first = `swat goal ${i},${j} is not a real node`;
      }
    }
    expect(goals > 0 && swat > 0, `no goals produced (${goals}, ${swat})`);
    expect(first === '', first);
    return `${goals} plan goals, ${swat} swat goals`;
  });

  test('P4', 'cells: patrol / search / reserve targets are real junctions', () => {
    const rnd = mulberry32(0x5eed4);
    const cases = [['patrol', 'chaser', 'scatter'], ['search', 'chaser', 'scatter'], ['chase', 'patrol', 'scatter']];
    let n = 0, first = '';
    for (const [state, kind, phase] of cases) {
      const fx = mkFsm(E.CopFsm, phase);
      for (let k = 0; k < N; k++) {
        const t = targetOnce(fx, rnd, state, kind);
        n++;
        const i = t[0] / L, j = t[1] / L;
        if (!(Number.isInteger(i) && Number.isInteger(j) && RG.isJunction(i, j)) && !first) first = `${state}/${kind} target ${i},${j} is not a junction`;
      }
    }
    expect(first === '', first);
    return `${n} targets`;
  });

  console.log(failures ? `\nFAIL: ${failures} of ${total} tests failed` : `\nPASS: all ${total} tests passed`);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
