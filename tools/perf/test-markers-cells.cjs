const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..', '..');
const CITY = path.join(ROOT, 'src/app/services/city');
const SM_REL = 'src/app/services/city/service-markers.ts';
const SK_REL = 'src/app/services/city/street-kit.ts';
const LOOP_REL = 'src/app/services/game-loop.service.ts';

function git(args) {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (e) {
    return null;
  }
}
const pinRaw = git(['rev-parse', '5615408']);
const PIN = pinRaw === null ? null : pinRaw.trim();
function pinned(rel) {
  if (PIN === null) return null;
  return git(['show', `${PIN}:${rel}`]);
}
function mutate(src, from, to) {
  if (src.split(from).length !== 2) return null;
  return src.replace(from, () => to);
}

const smCur = fs.readFileSync(path.join(ROOT, SM_REL), 'utf8');
const skCur = fs.readFileSync(path.join(ROOT, SK_REL), 'utf8');
const smPreSrc = pinned(SM_REL);
const skPreSrc = pinned(SK_REL);
const smMutSrc = mutate(smCur, 'hasArm(cx, cy, 0, along)', 'true');
const smMut2Src = mutate(smCur, 'lo + edge', 'lo');
const skMutSrc = mutate(skCur, 'hasArm(cx, cy, 0, along)', 'true');

const MISSING = "export function markerSpot() { throw new Error('missing pin or anchor'); }\n" +
  "export function homeMarkerSpot() { throw new Error('missing pin or anchor'); }\n" +
  "export class ServiceMarkers { place() { throw new Error('missing pin or anchor'); } }\n" +
  "export class StreetKit { buildBusStop() { throw new Error('missing pin or anchor'); } }\n";
const RG_UNIFORM = "export * from '../../models/road-grid';\n" +
  "import { ROAD_LINE } from '../../models/road-grid';\n" +
  'export const isRoadX = () => true;\n' +
  'export const isRoadZ = () => true;\n' +
  'export const nearestRoadX = (v) => Math.round(v / ROAD_LINE) * ROAD_LINE;\n' +
  'export const nearestRoadZ = (v) => Math.round(v / ROAD_LINE) * ROAD_LINE;\n' +
  'export function nearestStreetPoint(x, z, out) {\n' +
  '  const lx = nearestRoadX(x), lz = nearestRoadZ(z);\n' +
  '  if (Math.abs(z - lz) < Math.abs(x - lx)) { out.x = x; out.z = lz; out.alongX = true; }\n' +
  '  else { out.x = lx; out.z = z; out.alongX = false; }\n' +
  '  return out;\n' +
  '}\n';
const MODULES = {
  'virt:rgUniform': RG_UNIFORM,
  'virt:smPre': smPreSrc === null ? MISSING : smPreSrc,
  'virt:skPre': skPreSrc === null ? MISSING : skPreSrc,
  'virt:smMut': smMutSrc === null ? MISSING : smMutSrc,
  'virt:smMut2': smMut2Src === null ? MISSING : smMut2Src,
  'virt:skMut': skMutSrc === null ? MISSING : skMutSrc,
};

const stubs = {
  name: 'stubs',
  setup(b) {
    b.onResolve({ filter: /(graphics|game-state)\.service$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export class GraphicsService {} export class GameStateService {}', loader: 'js' }));
    b.onResolve({ filter: /models\/road-grid$/, namespace: 'virt' }, (a) => (
      a.importer === 'virt:rgUniform'
        ? { path: path.join(ROOT, 'src/app/models/road-grid.ts') }
        : { path: 'virt:rgUniform', namespace: 'virt' }));
    b.onResolve({ filter: /^virt:/ }, (a) => ({ path: a.path, namespace: 'virt' }));
    b.onLoad({ filter: /.*/, namespace: 'virt' }, (a) => ({ contents: MODULES[a.path], loader: 'ts', resolveDir: CITY }));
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
let total = 0;
function line(kind, id, name, detail) {
  console.log(`${kind}  ${String(id).padEnd(4)} ${name}${detail ? '  — ' + detail : ''}`);
}
function test(id, name, fn) {
  let detail = '';
  let ok = false;
  try { detail = fn() || ''; ok = true; } catch (e) { detail = e && e.message ? e.message : String(e); }
  total++;
  if (!ok) failures++;
  line(ok ? 'PASS' : 'FAIL', id, name, detail);
}
function info(id, text) { line('INFO', id, text, ''); }
function expect(cond, msg) { if (!cond) throw new Error(msg); }

(async () => {
  const r = await esbuild.build({
    stdin: {
      contents:
        "export { markerSpot, homeMarkerSpot, ServiceMarkers } from './src/app/services/city/service-markers';\n" +
        "export { StreetKit } from './src/app/services/city/street-kit';\n" +
        "export * as smPre from 'virt:smPre'; export * as skPre from 'virt:skPre';\n" +
        "export * as smMut from 'virt:smMut'; export * as smMut2 from 'virt:smMut2'; export * as skMut from 'virt:skMut';\n" +
        "export * as RG from './src/app/models/road-grid'; export { CONFIG } from './src/app/models/constants';\n" +
        "export { hash2 } from './src/app/models/utils';\n",
      resolveDir: ROOT, loader: 'ts',
    },
    bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'error', plugins: [stubs],
    tsconfig: path.join(ROOT, 'tsconfig.app.json'),
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', r.outputFiles[0].text)(mod, mod.exports, require);
  const E = mod.exports;
  const { RG, CONFIG, hash2, smPre, skPre, smMut, smMut2, skMut } = E;

  const loopSrc = fs.readFileSync(path.join(ROOT, LOOP_REL), 'utf8');
  const sm = loopSrc.match(/\n( *const rw = CONFIG\.ROAD_W \/ 2;\n[\s\S]*?this\.player\.angle = [^\n]*;)\n/);
  if (!sm) throw new Error('spawn block not found in game-loop.service.ts');
  const spawnFn = new Function('CONFIG', 'homeMarkerSpot', 'hash2', esbuild.transformSync(sm[1], { loader: 'ts' }).code);

  const L = CONFIG.CHUNK;
  const HALF = L / 2;
  const RW = CONFIG.ROAD_W / 2;
  const OFF = RW - 3.5;
  const BAY = RW - 3.0;
  const GFX = { geo: { cyl: null } };
  const VARIANTS = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]];
  const P = { x: 0, z: 0, alongX: false, i: 0, j: 0, dist: 0 };

  const W = {
    near: { x0: -20, x1: 20, y0: -20, y1: 20 },
    far: { x0: 20, x1: 60, y0: -50, y1: -10 },
    id30: { x0: -30, x1: 30, y0: -30, y1: 30 },
    wide: { x0: -60, x1: 60, y0: -60, y1: 60 },
  };
  function chunks(w) {
    const a = [];
    for (let y = w.y0; y <= w.y1; y++) for (let x = w.x0; x <= w.x1; x++) a.push([x, y]);
    return a;
  }

  function recorder() {
    const calls = [];
    return {
      calls,
      quad(...a) { calls.push(['quad', ...a]); },
      box(...a) { calls.push(['box', ...a]); },
      geo(...a) { calls.push(['geo', ...a]); },
      in(l, fn) { calls.push(['in', l]); fn(); },
    };
  }

  function makeState(home, lists = {}) {
    const l = (k) => () => lists[k] || [];
    return {
      homeChunkX: () => home[0], homeChunkY: () => home[1],
      purchasedVaultLocations: l('vault'), purchasedWorkshopLocations: l('workshop'), purchasedAirportLocations: l('airport'),
      purchasedBettingHouseLocations: l('betting'), purchasedNewHomeLocations: l('newHome'),
    };
  }

  function locsFor(cx, cy) {
    const rnd = mulberry32(((cx * 73856093) ^ (cy * 19349663) ^ 0x5EED) | 0);
    const sg = () => (rnd() < 0.5 ? -1 : 1);
    const out = [];
    const mk = (dx, dz, tag) => ({ cx, cy, worldX: cx * L + dx, worldZ: cy * L + dz, side: sg(), tag });
    for (let k = 0; k < 2; k++) {
      const onX = rnd() < 0.5;
      const a = sg() * (12 + rnd() * 26);
      const b = (rnd() - 0.5) * 6;
      out.push(mk(onX ? a : b, onX ? b : a, 'rand'));
    }
    out.push(mk(0, 0, 'zero'));
    out.push(mk(0, sg() * 30, 'dx0'));
    out.push(mk(sg() * 30, 0, 'dz0'));
    out.push(mk(sg() * 25, sg() * 25, 'diag'));
    return out;
  }

  function predictedHit(cx, cy, loc) {
    const dx = loc.worldX - cx * L;
    const dz = loc.worldZ - cy * L;
    return Math.abs(dx) > Math.abs(dz) ? RG.hasArm(cx, cy, dx, 0) : RG.hasArm(cx, cy, 0, dz);
  }

  function sig(ms, kit, cx, cy, withZero) {
    const o = [];
    const out = { gx: 0, gz: 0, isXRoad: false, side: 1 };
    const push = (sp) => { o.push(sp.gx, sp.gz, sp.isXRoad, sp.side); };
    for (const v of VARIANTS) push(ms(cx, cy, !!v[0], !!v[1], !!v[2], null, RW, HALF, out));
    for (const loc of locsFor(cx, cy)) {
      if (!withZero && loc.tag === 'zero') continue;
      push(ms(cx, cy, false, false, false, loc, RW, HALF, out));
    }
    const bk = recorder();
    const stops = kit.buildBusStop(bk, cx, cy);
    o.push(stops.length);
    for (const s of stops) o.push(s.id, s.x, s.z, s.r, s.wx, s.wz, s.dir[0], s.dir[1]);
    o.push(bk.calls.length);
    for (const c of bk.calls) {
      o.push(c.length);
      for (const a of c) o.push(a === null ? 'null' : typeof a === 'object' ? 'obj' : a);
    }
    return o;
  }
  function diffIndex(a, b) {
    if (a.length !== b.length) return Math.min(a.length, b.length);
    for (let k = 0; k < a.length; k++) if (!Object.is(a[k], b[k])) return k;
    return -1;
  }

  const kitCur = new E.StreetKit(GFX, () => RW);
  const kitPre = new skPre.StreetKit(GFX, () => RW);
  const kitMut = new skMut.StreetKit(GFX, () => RW);

  function armsList(list) {
    return list.map(([cx, cy]) => [cx, cy, RG.armsAt(cx, cy)]);
  }

  function armViolation(cx, cy, sp) {
    const onArm = sp.isXRoad
      ? RG.hasArm(cx, cy, sp.gx, 0) && Math.abs(sp.gz) === OFF
      : RG.hasArm(cx, cy, 0, sp.gz) && Math.abs(sp.gx) === OFF;
    if (!onArm) return 'off-arm';
    const along = sp.isXRoad ? sp.gx : sp.gz;
    if (Math.abs(along) > HALF + 1e-9) return 'along>half';
    const q = RG.nearestStreetPoint2D(cx * L + sp.gx, cy * L + sp.gz, P);
    if (q.dist > OFF + 1e-9) return 'dist';
    if (q.alongX !== sp.isXRoad) return 'axis';
    return null;
  }

  function fallbackViolation(sp, cx, cy) {
    const wx = cx * L + sp.gx;
    const wz = cy * L + sp.gz;
    const q = RG.nearestStreetPoint2D(wx, wz, P);
    if (q.dist > OFF + 1e-9) return 'dist';
    if (q.alongX !== sp.isXRoad) return 'axis';
    if (!(q.alongX ? RG.hasArm(q.i, q.j, 1, 0) : RG.hasArm(q.i, q.j, 0, 1))) return 'no-segment';
    const u = q.alongX ? wx : wz;
    const lo = (q.alongX ? q.i : q.j) * L;
    if (Math.min(u - lo, lo + L - u) < 0.85 * HALF - 1e-9) return 'near-end';
    const ni = Math.round(wx / L);
    const nj = Math.round(wz / L);
    if (Math.abs(wx - ni * L) <= RW && Math.abs(wz - nj * L) <= RW) return 'in-node-box';
    return null;
  }

  function scan4(ms, list) {
    const out = { gx: 0, gz: 0, isXRoad: false, side: 1 };
    let n = 0, viol = 0, first = null;
    for (const [cx, cy, arms] of armsList(list)) {
      const check = (sp, what) => {
        n++;
        const v = armViolation(cx, cy, sp);
        if (v === null) return;
        viol++;
        if (first === null) first = `${what} chunk ${cx},${cy}: ${v}`;
      };
      if (arms !== 0) {
        for (const v of VARIANTS) check(ms(cx, cy, !!v[0], !!v[1], !!v[2], null, RW, HALF, out), 'variant');
      }
      for (const loc of locsFor(cx, cy)) {
        if (!predictedHit(cx, cy, loc)) continue;
        check(ms(cx, cy, false, false, false, loc, RW, HALF, out), `prop ${loc.tag}`);
      }
    }
    return { n, viol, first };
  }

  function scan5(ms, list) {
    const out = { gx: 0, gz: 0, isXRoad: false, side: 1 };
    let n = 0, viol = 0, first = null, outside = 0, maxOut = 0;
    for (const [cx, cy, arms] of armsList(list)) {
      const check = (sp, what) => {
        n++;
        const v = fallbackViolation(sp, cx, cy);
        const ov = Math.max(Math.abs(sp.gx), Math.abs(sp.gz)) - HALF;
        if (ov > 1e-9) { outside++; if (ov > maxOut) maxOut = ov; }
        if (v === null) return;
        viol++;
        if (first === null) first = `${what} chunk ${cx},${cy}: ${v}`;
      };
      if (arms === 0) {
        for (const v of VARIANTS) check(ms(cx, cy, !!v[0], !!v[1], !!v[2], null, RW, HALF, out), 'variant');
      }
      for (const loc of locsFor(cx, cy)) {
        if (predictedHit(cx, cy, loc)) continue;
        check(ms(cx, cy, false, false, false, loc, RW, HALF, out), `prop ${loc.tag}`);
      }
    }
    return { n, viol, first, outside, maxOut };
  }

  function targetsOf(list) {
    return list.map(([cx, cy]) => kitPre.buildBusStop(recorder(), cx, cy).length > 0);
  }

  function scan6(kit, list, isTarget) {
    let stops = 0, viol = 0, first = null, droppedNone = 0, targets = 0;
    const bad = (cx, cy, why) => { viol++; if (first === null) first = `chunk ${cx},${cy}: ${why}`; };
    list.forEach(([cx, cy], idx) => {
      const arms = RG.armsAt(cx, cy);
      const bk = recorder();
      const res = kit.buildBusStop(bk, cx, cy);
      if (isTarget[idx]) targets++;
      if (arms === 0) {
        if (isTarget[idx]) droppedNone++;
        if (res.length !== 0 || bk.calls.length !== 0) bad(cx, cy, 'stop or geometry in a none chunk');
        return;
      }
      if (isTarget[idx] && res.length !== 1) bad(cx, cy, 'target chunk with arms lost its stop');
      if (!isTarget[idx] && res.length !== 0) bad(cx, cy, 'non-target chunk emitted a stop');
      for (const s of res) {
        stops++;
        const ox = cx * L;
        const oz = cy * L;
        const lx = s.x - ox;
        const lz = s.z - oz;
        const vertical = s.dir[0] === 0;
        if (vertical) {
          if (!RG.hasArm(cx, cy, 0, lz)) bad(cx, cy, 'vertical stop without arm');
          else if (Math.abs(Math.abs(lx) - BAY) > 1e-9) bad(cx, cy, 'vertical bay offset');
          else if (s.dir[1] !== Math.sign(lx)) bad(cx, cy, 'vertical dir');
          else if (Math.abs(lz) + 8.5 > HALF + 1e-9) bad(cx, cy, 'vertical along');
        } else {
          if (!RG.hasArm(cx, cy, lx, 0)) bad(cx, cy, 'horizontal stop without arm');
          else if (Math.abs(Math.abs(lz) - BAY) > 1e-9) bad(cx, cy, 'horizontal bay offset');
          else if (s.dir[0] !== -Math.sign(lz) || s.dir[1] !== 0) bad(cx, cy, 'horizontal dir');
          else if (Math.abs(lx) + 8.5 > HALF + 1e-9) bad(cx, cy, 'horizontal along');
        }
      }
    });
    return { stops, viol, first, droppedNone, targets };
  }

  function countStops(kit, list) {
    let n = 0;
    for (const [cx, cy] of list) n += kit.buildBusStop(recorder(), cx, cy).length;
    return n;
  }

  function markerOf(gameState, ServiceMarkersCls) {
    const cx = gameState.homeChunkX(), cy = gameState.homeChunkY();
    const zones = [];
    new ServiceMarkersCls(GFX, gameState).place(recorder(), cx, cy, RW, HALF, zones);
    const z = zones.filter((s) => s.type === 'home');
    if (z.length !== 1) throw new Error(`home chunk ${cx},${cy}: ${z.length} home markers`);
    return z[0];
  }

  function spawnOf(gameState, homeMarkerSpot) {
    const self = { gameState, player: { x: NaN, z: NaN, angle: NaN, pos: { set(x, z) { self.player.x = x; self.player.z = z; } } } };
    spawnFn.call(self, CONFIG, homeMarkerSpot, hash2);
    return self.player;
  }

  function laneOk(p) {
    const alongZ = Math.abs(Math.cos(p.angle)) > 0.5;
    const ln = RG.streetLine(p.x, p.z, !alongZ);
    const lat = alongZ ? p.x - ln : p.z - ln;
    const right = alongZ ? Math.cos(p.angle) : -Math.sin(p.angle);
    const q = RG.nearestStreetPoint2D(p.x, p.z, P);
    return Math.abs(lat) <= RW && Math.sign(lat) === Math.sign(right) && q.alongX === !alongZ;
  }

  test('P2', `mutation anchors each occur exactly once`, () => {
    expect(smMutSrc !== null, "service-markers: 'hasArm(cx, cy, 0, along)' not exactly once");
    expect(smMut2Src !== null, "service-markers: 'lo + edge' not exactly once");
    expect(skMutSrc !== null, "street-kit: 'hasArm(cx, cy, 0, along)' not exactly once");
  });

  test('2', `cells fixed chunks (0,0),(12,0),(-12,0): ServiceMarkers zones == uniform-pre`, () => {
    const fixed = [[0, 0], [12, 0], [-12, 0]];
    const gs = makeState([0, 0]);
    const run = (Cls) => {
      return fixed.map(([cx, cy]) => {
        const zones = [];
        new Cls(GFX, gs).place(recorder(), cx, cy, RW, HALF, zones);
        return { arms: RG.armsAt(cx, cy), zones };
      });
    };
    const want = run(smPre.ServiceMarkers);
    const got = run(E.ServiceMarkers);
    let n = 0;
    fixed.forEach(([cx, cy], k) => {
      expect(want[k].zones.length === got[k].zones.length, `chunk ${cx},${cy}: zone count`);
      want[k].zones.forEach((z, q) => {
        const g = got[k].zones[q];
        expect(z.type === g.type && Object.is(z.x, g.x) && Object.is(z.z, g.z), `chunk ${cx},${cy}: ${z.type} ${z.x},${z.z} vs ${g.type} ${g.x},${g.z} (armsAt ${got[k].arms})`);
        n++;
      });
    });
    expect(n === 3, `expected 3 zones, got ${n}`);
    return `${n} zones, armsAt ${got.map((g) => g.arms).join(',')}`;
  });

  test('3', `cells '+' chunks (armsAt 15): markerSpot variants, prop cases and bus stop Object.is uniform-pre`, () => {
    const plus = [];
    for (const w of [W.near, W.far]) for (const [cx, cy] of chunks(w)) if (RG.armsAt(cx, cy) === 15) plus.push([cx, cy]);
    expect(plus.length > 0, 'no + chunk in the windows');
    const want = plus.map(([cx, cy]) => sig(smPre.markerSpot, kitPre, cx, cy, false));
    let stops = 0;
    plus.forEach(([cx, cy], k) => {
      const got = sig(E.markerSpot, kitCur, cx, cy, false);
      const d = diffIndex(got, want[k]);
      expect(d === -1, `chunk ${cx},${cy}: first difference at sig index ${d} (${got[d]} vs ${want[k][d]})`);
      stops += kitCur.buildBusStop(recorder(), cx, cy).length;
    });
    return `${plus.length} + chunks, ${stops} stops`;
  });

  const NEAR_FAR = [...chunks(W.near), ...chunks(W.far)];

  for (const wn of ['near', 'far']) {
    test(`4${wn[0]}`, `cells ${wn}: spots on a present half-arm, within chunk, on the lane axis`, () => {
        const res = scan4(E.markerSpot, chunks(W[wn]));
      expect(res.n > 0, 'nothing scanned');
      expect(res.viol === 0, `${res.viol} violations of ${res.n}; first ${res.first}`);
      return `${res.n} spots, 0 violations`;
    });
  }
  test('4i', `cells: the same arm check on pre markerSpot (reference)`, () => {
    const res = scan4(smPre.markerSpot, NEAR_FAR);
    info('4i', `N_pre = ${res.viol} violations of ${res.n} spots; first ${res.first}`);
    return `N_pre ${res.viol}`;
  });

  for (const wn of ['near', 'far']) {
    test(`5${wn[0]}`, `cells ${wn}: fallback spots on a present segment, away from segment ends and node boxes`, () => {
        const res = scan5(E.markerSpot, chunks(W[wn]));
      expect(res.n > 0, 'nothing scanned');
      info(`5${wn[0]}`, `${res.outside} of ${res.n} fallback spots outside their chunk, max ${res.maxOut.toFixed(2)} m outside`);
      expect(res.viol === 0, `${res.viol} violations of ${res.n}; first ${res.first}`);
      return `${res.n} spots, 0 violations`;
    });
  }

  for (const wn of ['near', 'far']) {
    test(`6${wn[0]}`, `cells ${wn}: bus stops only on present half-arms, none chunks emit nothing`, () => {
      const list = chunks(W[wn]);
      const tg = targetsOf(list);
        const res = scan6(kitCur, list, tg);
      expect(res.targets > 0, 'no target chunks');
      info(`6${wn[0]}`, `stops cur ${res.stops}, pre ${countStops(kitPre, list)}, uniform ${res.targets}; target chunks dropped (none) ${res.droppedNone}`);
      expect(res.viol === 0, `${res.viol} violations; first ${res.first}`);
      return `${res.stops} stops of ${res.targets} targets, 0 violations`;
    });
  }

  const homesRng = mulberry32(0xB0B);
  const homes = [];
  for (let k = 0; k < 400; k++) {
    const cx = Math.floor(homesRng() * 61) - 30, cy = Math.floor(homesRng() * 61) - 30;
    const onX = homesRng() < 0.5;
    const a = (homesRng() < 0.5 ? -1 : 1) * (12 + homesRng() * 26), b = (homesRng() - 0.5) * 6;
    const loc = { cx, cy, worldX: cx * L + (onX ? a : b), worldZ: cy * L + (onX ? b : a), side: homesRng() < 0.5 ? -1 : 1 };
    homes.push(makeState([cx, cy], { newHome: [loc] }));
  }

  test('7a', `cells: 400 purchased homes: spawn == home marker (Object.is), lane-consistent`, () => {
    for (const gs of homes) {
      const p = spawnOf(gs, E.homeMarkerSpot);
      const mk = markerOf(gs, E.ServiceMarkers);
      expect(Object.is(p.x, mk.x) && Object.is(p.z, mk.z), `home ${gs.homeChunkX()},${gs.homeChunkY()}: spawn ${p.x},${p.z} vs marker ${mk.x},${mk.z}`);
      expect(laneOk(p), `home ${gs.homeChunkX()},${gs.homeChunkY()}: heading ${p.angle} at ${p.x},${p.z} not on its lane`);
    }
    return `${homes.length} homes`;
  });

  test('7b', `cells: 200 server-homeChunk states over +, T and none chunks: spawn == marker, lane-consistent`, () => {
    const rnd = mulberry32(0x5E7);
    const want = { plus: 67, tee: 67, none: 66 };
    const have = { plus: 0, tee: 0, none: 0 };
    const states = [];
    for (let tries = 0; tries < 200000 && states.length < 200; tries++) {
      const cx = Math.floor(rnd() * 121) - 60, cy = Math.floor(rnd() * 121) - 60;
      const arms = RG.armsAt(cx, cy);
      const cls = arms === 15 ? 'plus' : arms === 0 ? 'none' : RG.nodeDegree(cx, cy) === 3 ? 'tee' : null;
      if (cls === null || have[cls] >= want[cls]) continue;
      have[cls]++;
      states.push(makeState([cx, cy]));
    }
    expect(states.length === 200, `only ${states.length} states found (${JSON.stringify(have)})`);
    for (const gs of states) {
      const p = spawnOf(gs, E.homeMarkerSpot);
      const mk = markerOf(gs, E.ServiceMarkers);
      expect(Object.is(p.x, mk.x) && Object.is(p.z, mk.z), `home ${gs.homeChunkX()},${gs.homeChunkY()}: spawn ${p.x},${p.z} vs marker ${mk.x},${mk.z}`);
      expect(laneOk(p), `home ${gs.homeChunkX()},${gs.homeChunkY()}: heading ${p.angle} at ${p.x},${p.z} not on its lane`);
    }
    return `+ ${have.plus}, T ${have.tee}, none ${have.none}`;
  });

  test('7c', `default home (0,0): cells spawn == uniform-pre incl. angle`, () => {
    const gs = makeState([0, 0]);
    const ref = spawnOf(gs, smPre.homeMarkerSpot);
    const p = spawnOf(gs, E.homeMarkerSpot);
    expect(Object.is(p.x, ref.x) && Object.is(p.z, ref.z) && Object.is(p.angle, ref.angle), `cells: (${p.x},${p.z},${p.angle}) vs uniform-pre (${ref.x},${ref.z},${ref.angle})`);
    const mk = markerOf(gs, E.ServiceMarkers);
    expect(Object.is(p.x, mk.x) && Object.is(p.z, mk.z), `spawn ${p.x},${p.z} vs marker ${mk.x},${mk.z}`);
    expect(laneOk(p), 'heading does not match the lane side');
    return `(${ref.x}, ${ref.z}) angle ${ref.angle}`;
  });

  function legacySpawn(gs) {
    const half = CONFIG.CHUNK / 2;
    const homeX = gs.homeChunkX() * CONFIG.CHUNK;
    const homeZ = gs.homeChunkY() * CONFIG.CHUNK;
    const s = hash2(homeX, homeZ) > 0.5 ? 1 : -1;
    const gzRand = hash2(homeX, homeZ);
    return { x: homeX + s * (RW - 3.5), z: homeZ + half * 0.85 * (gzRand > 0.5 ? 1 : -1), angle: s > 0 ? 0 : Math.PI };
  }

  test('7d', `default home (0,0) with purchases elsewhere: cells spawn == legacy spawn formula`, () => {
    const gs0 = makeState([0, 0]);
    const gs = makeState([0, 0], { vault: [{ cx: 5, cy: 3, worldX: 425, worldZ: 241, side: 1 }], newHome: [{ cx: -8, cy: 2, worldX: -641, worldZ: 190, side: -1 }] });
    const p = spawnOf(gs, E.homeMarkerSpot), p0 = spawnOf(gs0, E.homeMarkerSpot), old = legacySpawn(gs);
    expect(Object.is(p.x, p0.x) && Object.is(p.z, p0.z) && Object.is(p.angle, p0.angle), 'purchases elsewhere moved the spawn');
    expect(Object.is(p.x, old.x) && Object.is(p.z, old.z) && Object.is(p.angle, old.angle), `(${p.x},${p.z},${p.angle}) vs legacy (${old.x},${old.z},${old.angle})`);
  });

  test('7e', `cells: 600 mixed-purchase states in the home chunk: spawn == marker, lane-consistent`, () => {
    const r = mulberry32(77);
    for (let k = 0; k < 200; k++) {
      const cx = Math.floor(r() * 61) - 30, cy = Math.floor(r() * 61) - 30;
      const v = { cx, cy, worldX: cx * L + 20, worldZ: cy * L + 1, side: 1 };
      const h = { cx, cy, worldX: cx * L - 2, worldZ: cy * L - 30, side: -1 };
      for (const gs of [makeState([cx, cy]), makeState([cx, cy], { vault: [v] }), makeState([cx, cy], { vault: [v], newHome: [h] })]) {
        const p = spawnOf(gs, E.homeMarkerSpot), mk = markerOf(gs, E.ServiceMarkers);
        expect(Object.is(p.x, mk.x) && Object.is(p.z, mk.z), `home ${cx},${cy}: spawn ${p.x},${p.z} vs marker ${mk.x},${mk.z}`);
        expect(laneOk(p), `home ${cx},${cy}: heading ${p.angle} at ${p.x},${p.z} not on its lane`);
      }
    }
    return '600 states';
  });

  test('8', `mutation self-test: each mutant must be caught by its check`, () => {
    expect(smMutSrc !== null && smMut2Src !== null && skMutSrc !== null, 'a mutation anchor is missing');
    const a = scan4(smMut.markerSpot, NEAR_FAR);
    const b = scan5(smMut2.markerSpot, NEAR_FAR);
    const wide = chunks(W.wide);
    const tg = targetsOf(wide);
    const c = scan6(kitMut, wide, tg);
    const counts = `smMut test-4 violations ${a.viol}, smMut2 test-5 violations ${b.viol}, skMut test-6 violations ${c.viol}`;
    expect(a.viol > 0, `smMut survived (${counts})`);
    expect(b.viol > 0, `smMut2 survived (${counts})`);
    expect(c.viol > 0, `skMut survived (${counts})`);
    return counts;
  });

  test('e', `cells determinism: forward and reverse query order give identical results`, () => {
    const fwd = [];
    NEAR_FAR.forEach(([cx, cy], k) => { fwd[k] = sig(E.markerSpot, kitCur, cx, cy, true); });
    for (let k = NEAR_FAR.length - 1; k >= 0; k--) {
      const [cx, cy] = NEAR_FAR[k];
      const d = diffIndex(sig(E.markerSpot, kitCur, cx, cy, true), fwd[k]);
      expect(d === -1, `chunk ${cx},${cy}: reverse order differs at sig index ${d}`);
    }
    return `${NEAR_FAR.length} chunks`;
  });

  console.log(failures ? `\nFAIL: ${failures} of ${total} tests failed` : `\nPASS: all ${total} tests passed`);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
