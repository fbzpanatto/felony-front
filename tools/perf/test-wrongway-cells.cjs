const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..', '..');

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
function test(id, name, fn) {
  let detail = '';
  let ok = false;
  try { detail = fn() || ''; ok = true; } catch (e) { detail = e && e.message ? e.message : String(e); }
  total++;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${String(id).padEnd(4)} ${name}${detail ? '  - ' + detail : ''}`);
}
function expect(cond, msg) { if (!cond) throw new Error(msg); }

(async () => {
  const r = await esbuild.build({
    stdin: {
      contents:
        "export { wrongWayInCells } from './src/app/services/game/wrong-way';\n" +
        "export { collectMinimapRuns } from './src/app/services/game/hud';\n" +
        "export * as RG from './src/app/models/road-grid'; export { CONFIG } from './src/app/models/constants';\n",
      resolveDir: ROOT, loader: 'ts',
    },
    bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'error',
    tsconfig: path.join(ROOT, 'tsconfig.app.json'),
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', r.outputFiles[0].text)(mod, mod.exports, require);
  const { wrongWayInCells, collectMinimapRuns, RG, CONFIG } = mod.exports;

  const L = CONFIG.CHUNK;
  const HALF = CONFIG.ROAD_W / 2;
  const AREAS = [
    { name: 'dead block (-80,-80)', x: -80, z: -80 },
    { name: 'T spot (-3,-1)', x: -3 * L, z: -1 * L },
  ];

  function reference(px, pz, vx, vz) {
    const ni = Math.round(px / L), nj = Math.round(pz / L);
    for (let i = ni - 1; i <= ni + 1; i++) {
      for (let j = nj - 1; j <= nj + 1; j++) {
        if (Math.abs(px - i * L) <= HALF && Math.abs(pz - j * L) <= HALF && RG.isJunction(i, j)) return false;
      }
    }
    let best = Infinity, bestAlongX = false, bestLine = 0;
    const i0 = Math.floor(px / L) - 2, j0 = Math.floor(pz / L) - 2;
    for (let i = i0; i <= i0 + 4; i++) {
      for (let j = j0; j <= j0 + 4; j++) {
        if (RG.segZ(i, j) && px >= i * L && px <= (i + 1) * L) {
          const d = Math.abs(pz - j * L);
          if (d < best) { best = d; bestAlongX = true; bestLine = j * L; }
        }
        if (RG.segX(i, j) && pz >= j * L && pz <= (j + 1) * L) {
          const d = Math.abs(px - i * L);
          if (d < best) { best = d; bestAlongX = false; bestLine = i * L; }
        }
      }
    }
    if (best > HALF) return false;
    if (bestAlongX) {
      if (Math.abs(vx) <= 2 || Math.abs(vx) <= Math.abs(vz)) return false;
      return pz !== bestLine && (vx > 0) === (pz > bestLine);
    }
    if (Math.abs(vz) <= 2 || Math.abs(vz) <= Math.abs(vx)) return false;
    return px === bestLine || (vz > 0) !== (px > bestLine);
  }

  test('W1', 'cells helper agrees with brute-force lane-side reference', () => {
    const rnd = mulberry32(0x77a1);
    let n = 0, wrong = 0, ok = 0;
    const bad = [];
    for (const area of AREAS) {
      for (let k = 0; k < 4000; k++) {
        const px = area.x + (rnd() - 0.5) * 6 * L;
        const pz = area.z + (rnd() - 0.5) * 6 * L;
        const ang = rnd() * Math.PI * 2;
        const sp = 3 + rnd() * 30;
        const vx = Math.cos(ang) * sp, vz = Math.sin(ang) * sp;
        const got = wrongWayInCells(px, pz, vx, vz);
        const want = reference(px, pz, vx, vz);
        n++;
        if (want) wrong++; else ok++;
        if (got !== want && bad.length < 5) bad.push(`${area.name} (${px.toFixed(2)},${pz.toFixed(2)}) v(${vx.toFixed(1)},${vz.toFixed(1)}) got ${got} want ${want}`);
      }
    }
    expect(bad.length === 0, bad.join(' | '));
    expect(wrong > 100 && ok > 100, `degenerate sample: wrong=${wrong} ok=${ok}`);
    return `${n} samples, ${wrong} wrong-way, ${ok} clear`;
  });

  test('W2', 'no flag inside a junction box or far from every street', () => {
    let boxes = 0;
    for (let i = -6; i <= 6 && boxes < 20; i++) {
      for (let j = -6; j <= 6 && boxes < 20; j++) {
        if (!RG.isJunction(i, j)) continue;
        boxes++;
        for (const [vx, vz] of [[20, 0], [-20, 0], [0, 20], [0, -20]]) {
          expect(!wrongWayInCells(i * L + 1, j * L - 1, vx, vz), `flag in box (${i},${j})`);
        }
      }
    }
    expect(boxes > 0, 'no junction found');
    return `${boxes} junction boxes`;
  });

  test('M1', 'minimap runs equal the segX/segZ ground truth', () => {
    const out = [];
    let wins = 0, runsTotal = 0;
    for (const area of AREAS) {
      for (const [w, h] of [[10, 10], [14, 9], [3, 3]]) {
        const i0 = Math.round(area.x / L) - (w >> 1), j0 = Math.round(area.z / L) - (h >> 1);
        const i1 = i0 + w, j1 = j0 + h;
        const n = collectMinimapRuns(i0, i1, j0, j1, out);
        expect(n % 4 === 0, 'run buffer not in quadruples');
        const gotZ = new Set(), gotX = new Set();
        for (let q = 0; q < n; q += 4) {
          const [axis, line, a, b] = [out[q], out[q + 1], out[q + 2], out[q + 3]];
          expect(b > a, 'empty run');
          for (let t = a; t < b; t++) (axis === 0 ? gotZ : gotX).add(axis === 0 ? `${t},${line}` : `${line},${t}`);
          runsTotal++;
        }
        const wantZ = new Set(), wantX = new Set();
        for (let i = i0; i < i1; i++) for (let j = j0; j <= j1; j++) if (RG.segZ(i, j)) wantZ.add(`${i},${j}`);
        for (let i = i0; i <= i1; i++) for (let j = j0; j < j1; j++) if (RG.segX(i, j)) wantX.add(`${i},${j}`);
        const same = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
        expect(same(gotZ, wantZ) && same(gotX, wantX), `${area.name} ${w}x${h} segment set differs`);
        wins++;
      }
    }
    return `${wins} windows, ${runsTotal} runs`;
  });

  console.log(failures ? `\nFAIL: ${failures} of ${total} tests failed` : `\nPASS: all ${total} tests passed`);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
