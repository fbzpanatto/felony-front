const path = require('path');
const fs = require('fs');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..', '..');
const CITY = path.join(ROOT, 'src/app/services/city');
const SIG_REL = 'src/app/services/city/signals.ts';

function mutate(src, from, to) {
  if (src.split(from).length !== 2) return null;
  return src.replace(from, () => to);
}

const ARM_LINE = '          if (!hasArm(i, j, -d[0], -d[1])) continue;\n';

const current = fs.readFileSync(path.join(ROOT, SIG_REL), 'utf8');
const mutArmSrc = mutate(current, ARM_LINE, '');

const MISSING = "export class Signals { constructor() { throw new Error('missing pin or anchor'); } }\n";
const MODULES = {
  'virt:cur': current,
  'virt:mutArm': mutArmSrc === null ? MISSING : mutArmSrc,
};

async function load() {
  const r = await esbuild.build({
    stdin: {
      contents: Object.keys(MODULES).map((k, n) => `export { Signals as S${n} } from '${k}';`).join('\n') +
        "\nexport * as RG from './src/app/models/road-grid'; export { CONFIG } from './src/app/models/constants'; export * as THREE from 'three';",
      resolveDir: ROOT, loader: 'ts',
    },
    bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'error',
    tsconfig: path.join(ROOT, 'tsconfig.app.json'),
    plugins: [{
      name: 'virt',
      setup(b) {
        b.onResolve({ filter: /^virt:/ }, a => ({ path: a.path, namespace: 'virt' }));
        b.onLoad({ filter: /.*/, namespace: 'virt' }, a => ({ contents: MODULES[a.path], loader: 'ts', resolveDir: CITY }));
      },
    }],
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', r.outputFiles[0].text)(mod, mod.exports, require);
  const e = mod.exports;
  return { Cur: e.S0, MutArm: e.S1, RG: e.RG, CONFIG: e.CONFIG, THREE: e.THREE };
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
const results = [];
function test(id, name, fn) {
  let detail = '';
  let ok = false;
  try { detail = fn() || ''; ok = true; } catch (e) { detail = e && e.message ? e.message : String(e); }
  if (!ok) failures++;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${String(id).padEnd(4)} ${name}${detail ? '  — ' + detail : ''}`);
}
function expect(cond, msg) { if (!cond) throw new Error(msg); }

load().then(({ Cur, MutArm, RG, CONFIG, THREE }) => {
  const LINE = RG.ROAD_LINE;
  const RW = CONFIG.ROAD_W / 2;
  const TOL = 1e-6;
  const graphics = {
    geo: { sinal: new THREE.BoxGeometry(1, 3, 1), sphere: new THREE.SphereGeometry(1), plane: new THREE.PlaneGeometry(1, 1) },
    mat: { dark: new THREE.MeshBasicMaterial({ color: 0x111111 }) },
    matSprite: { glow: new THREE.SpriteMaterial({ color: 0xffffff }) },
  };
  function make(S) {
    const s = new S(graphics);
    s.init(new THREE.Scene());
    return s;
  }
  function headsOf(s) {
    const out = [];
    for (const h of s.lightHeads) {
      out.push({
        vis: h.group.visible, barVis: h.bar.visible,
        gx: h.group.position.x, gy: h.group.position.y, gz: h.group.position.z, ry: h.group.rotation.y,
        bx: h.bar.position.x, by: h.bar.position.y, bz: h.bar.position.z, sx: h.bar.scale.x, sz: h.bar.scale.z,
        bulbs: h.bulbs.map(b => b.material.color.getHex()).join(','),
        halo: h.halo.material.color.getHex(), haloY: h.halo.position.y, bar: h.bar.material.color.getHex(),
      });
    }
    return out;
  }
  const WINDOWS = [
    { i0: -20, i1: 20, j0: -20, j1: 20 },
    { i0: 980, i1: 1020, j0: -1020, j1: -980 },
  ];

  function checkP(S) {
    const s = make(S);
    const out = { fail: 0, first: '', junc: 0, tees: 0, plus: 0, nonJ: 0 };
    const bad = (m) => { if (!out.fail) out.first = m; out.fail++; };
    let tt = 0;
    for (const w of WINDOWS) {
      for (let i = w.i0; i <= w.i1; i++) {
        for (let j = w.j0; j <= w.j1; j++) {
          if (RG.isJunction(i, j)) {
            out.junc++;
            const deg = RG.nodeDegree(i, j);
            if (deg === 3) out.tees++; else if (deg === 4) out.plus++; else bad(`junction ${i},${j} has degree ${deg}`);
            for (const t of [0, 7.3, 33.1]) {
              if (Object.is(s.lightState(i, j, t), S.DEAD_STATE)) bad(`junction ${i},${j} t ${t}: lightState is DEAD_STATE`);
              if (Object.is(s.lightTiming(i, j, t), S.DEAD_TIMING)) bad(`junction ${i},${j} t ${t}: lightTiming is DEAD_TIMING`);
            }
            s.signals.clear();
            tt += 0.01;
            s.reportDemand(i, j, true, tt);
            s.reportDemand(i, j, false, tt);
            if (s.signals.size !== 1) bad(`junction ${i},${j}: reportDemand created ${s.signals.size} controllers`);
          } else {
            out.nonJ++;
            for (const t of [0, 7.3, 33.1]) {
              const st = s.lightState(i, j, t), lt = s.lightTiming(i, j, t);
              if (!Object.is(st, S.DEAD_STATE) || !Object.is(st, s.lightState(i, j, t))) bad(`non-junction ${i},${j} t ${t}: lightState is not the shared DEAD_STATE`);
              if (!Object.is(lt, S.DEAD_TIMING) || !Object.is(lt, s.lightTiming(i, j, t))) bad(`non-junction ${i},${j} t ${t}: lightTiming is not the shared DEAD_TIMING`);
            }
            s.signals.clear();
            tt += 0.01;
            s.reportDemand(i, j, true, tt);
            s.reportDemand(i, j, false, tt);
            if (s.signals.size !== 0) bad(`non-junction ${i},${j}: reportDemand created ${s.signals.size} controllers`);
          }
        }
      }
    }
    return out;
  }

  function hPositions() {
    const pts = [];
    for (const w of WINDOWS) {
      for (let i = w.i0; i <= w.i1; i++) {
        for (let j = w.j0; j <= w.j1; j++) {
          pts.push([i * LINE, j * LINE]);
          for (const fx of [0.2, 0.5, 0.8]) for (const fz of [0.2, 0.5, 0.8]) pts.push([(i + fx) * LINE, (j + fz) * LINE]);
        }
      }
    }
    const rnd = mulberry32(4242);
    for (let n = 0; n < 2000; n++) {
      const w = WINDOWS[n % 2];
      pts.push([(w.i0 + rnd() * (w.i1 - w.i0)) * LINE, (w.j0 + rnd() * (w.j1 - w.j0)) * LINE]);
    }
    return pts;
  }

  function checkH(S) {
    const scene = new THREE.Scene();
    const s = new S(graphics);
    s.init(scene);
    const children0 = scene.children.length;
    const out = { fail: 0, first: '', n: 0, tees: 0, plus: 0, teeBad: 0, plusBad: 0, maxVis: 0 };
    const bad = (m) => { if (!out.fail) out.first = m; out.fail++; };
    const pts = hPositions();
    pts.forEach(([px, pz], n) => {
      const t = n * 0.37;
      s.updateLights(px, pz, t);
      out.n++;
      const where = `(${px.toFixed(1)}, ${pz.toFixed(1)})`;
      const counts = new Map();
      const seen = new Set();
      const heads = [];
      let visible = 0;
      for (const h of s.lightHeads) {
        if (!h.group.visible) { if (h.bar.visible) bad(`${where}: bar visible on a hidden head`); continue; }
        visible++;
        const gx = h.group.position.x, gz = h.group.position.z, ry = h.group.rotation.y;
        const d0 = -Math.round(Math.sin(ry)), d1 = -Math.round(Math.cos(ry));
        const nx = gx + d0 * (RW + 1.2) - d1 * (RW - 1.2);
        const nz = gz + d1 * (RW + 1.2) + d0 * (RW - 1.2);
        const i = Math.round(nx / LINE), j = Math.round(nz / LINE);
        if (Math.abs(nx - i * LINE) > TOL || Math.abs(nz - j * LINE) > TOL) { bad(`${where}: head ${gx},${gz} does not reconstruct to a node`); continue; }
        if (!RG.isJunction(i, j)) bad(`${where}: head at non-junction ${i},${j}`);
        if (!RG.hasArm(i, j, -d0, -d1)) bad(`${where}: head at ${i},${j} faces missing arm ${-d0},${-d1}`);
        const dk = `${i},${j},${d0},${d1}`;
        if (seen.has(dk)) bad(`${where}: duplicate head ${dk}`);
        seen.add(dk);
        const nk = `${i},${j}`;
        counts.set(nk, (counts.get(nk) || 0) + 1);
        heads.push([h, i, j, d0, d1]);
      }
      if (visible > 36) bad(`${where}: ${visible} visible heads`);
      if (visible > out.maxVis) out.maxVis = visible;
      for (const [h, i, j, d0, d1] of heads) {
        const st = s.lightState(i, j, t);
        const state = d1 !== 0 ? st.ns : st.ew;
        if (h.bar.visible !== (state !== 'green')) bad(`${where}: bar visibility at ${i},${j} for ${state}`);
        const bx = i * LINE - d0 * (RW + 1.4) + d1 * (RW * 0.5);
        const bz = j * LINE - d1 * (RW + 1.4) - d0 * (RW * 0.5);
        if (Math.abs(h.bar.position.x - bx) > TOL || Math.abs(h.bar.position.z - bz) > TOL) bad(`${where}: bar position at ${i},${j}`);
      }
      const ci = Math.round(px / LINE), cj = Math.round(pz / LINE);
      const want = new Set();
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) if (RG.isJunction(i, j)) want.add(`${i},${j}`);
      for (const k of want) if (!counts.has(k)) bad(`${where}: junction ${k} has no heads`);
      for (const [k, c] of counts) {
        if (!want.has(k)) { bad(`${where}: heads at ${k} outside the 3x3 window`); continue; }
        const [i, j] = k.split(',').map(Number);
        const deg = RG.nodeDegree(i, j);
        if (c !== deg) bad(`${where}: node ${k} has ${c} heads for degree ${deg}`);
        if (deg === 3) { out.tees++; if (c !== 3) out.teeBad++; }
        if (deg === 4) { out.plus++; if (c !== 4) out.plusBad++; }
      }
    });
    if (s.lightHeads.length !== 36) bad(`pool size ${s.lightHeads.length}`);
    if (scene.children.length !== children0) bad(`scene children ${children0} -> ${scene.children.length}`);
    return out;
  }

  test('k', 'LIGHT_MAX_GREEN stays below TRAFFIC_LEGIT_MAX', () => {
    expect(CONFIG.LIGHT_MAX_GREEN < CONFIG.TRAFFIC_LEGIT_MAX, `LIGHT_MAX_GREEN ${CONFIG.LIGHT_MAX_GREEN} >= TRAFFIC_LEGIT_MAX ${CONFIG.TRAFFIC_LEGIT_MAX}`);
    return `LIGHT_MAX_GREEN ${CONFIG.LIGHT_MAX_GREEN} < TRAFFIC_LEGIT_MAX ${CONFIG.TRAFFIC_LEGIT_MAX}`;
  });

  test('a', 'mutation anchor resolves (arm line exactly once)', () => {
    expect(mutArmSrc !== null, 'arm-filter line not exactly once in signals.ts');
  });

  test('p', 'cells node predicate: junction => degree 3/4, live state and one controller; otherwise shared DEAD objects and no controller', () => {
    const r = checkP(Cur);
    expect(r.tees > 0, 'no T junction in the windows');
    expect(r.plus > 0, "no '+' junction in the windows");
    expect(r.nonJ > 0, 'no non-junction in the windows');
    expect(r.fail === 0, `${r.fail} violations, first ${r.first}`);
    return `${r.junc} junctions (${r.tees} T, ${r.plus} +), ${r.nonJ} non-junctions`;
  });

  let hRun = null;
  test('h', 'cells heads: only junctions of the 3x3 window, only toward present arms, no duplicates, count == degree, bar matches state', () => {
    hRun = checkH(Cur);
    expect(hRun.n >= 4000, `only ${hRun.n} positions`);
    expect(hRun.tees > 0, 'no node with exactly 3 heads was seen');
    expect(hRun.plus > 0, 'no node with exactly 4 heads was seen');
    expect(hRun.maxVis <= 36, `${hRun.maxVis} visible heads`);
    expect(hRun.fail === 0, `${hRun.fail} violations of ${hRun.n} positions, first ${hRun.first}`);
    return `${hRun.n} positions, max ${hRun.maxVis} heads, ${hRun.tees} T nodes, ${hRun.plus} + nodes`;
  });

  test('c', "T junction shows exactly 3 heads none facing a missing arm; '+' shows 4", () => {
    expect(hRun !== null, 'test h did not run');
    expect(hRun.tees > 0 && hRun.plus > 0, 'no T or + node observed');
    expect(hRun.teeBad === 0, `${hRun.teeBad} T nodes without exactly 3 heads`);
    expect(hRun.plusBad === 0, `${hRun.plusBad} + nodes without exactly 4 heads`);
    return `${hRun.tees} T nodes, ${hRun.plus} + nodes`;
  });

  test('m', 'mutation self-test: dropping the arm filter fails (h)', () => {
    expect(mutArmSrc !== null, 'the mutation anchor is missing');
    const a = checkH(MutArm);
    expect(a.fail > 0, 'mutArm passed test h');
    return `mutArm: ${a.fail} violations (first ${a.first})`;
  });

  console.log(results.join('\n'));
  console.log(failures ? `\nFAIL: ${failures} of ${results.length} tests failed` : `\nPASS: all ${results.length} tests passed`);
  process.exit(failures ? 1 : 0);
}).catch(e => { console.log('FAIL: ' + (e && e.stack || e)); process.exit(1); });
