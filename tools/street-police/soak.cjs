/**
 * Street city police soak: runs the real StreetPolice at heat 3 on the lane graph of the three main seeds, with the
 * street traffic soak (ghost player driving the graph, real StreetTraffic yielding to the cops) and a stubbed world
 * (no solids, everything is road). Prints the counters per seed. Exits 1 on NaN, no cop spawned, or no sighting.
 *
 * Usage: node tools/street-police/soak.cjs [seconds] [--region] [--matrix]
 * --matrix runs heat 1/3/5 x slow/fast player over the main seeds and prints pursuit metrics per heat x car.
 */
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..', '..');
const args = process.argv.slice(2);
const SECONDS = Number(args.find(arg => /^\d+$/.test(arg))) || 300;
const REGION = args.includes('--region');
const MATRIX = args.includes('--matrix');
const ALL_CARS = {
  slow: { playerTop: 38, ghostSpeed: 14 }, fast: { playerTop: 52, ghostSpeed: 28 },
  bav20: { playerTop: 60.4, ghostSpeed: 32.5 }, tofu: { playerTop: 35.9, ghostSpeed: 14 },
};
const flag = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
const CAR_NAMES = flag('--cars')?.split(',') ?? ['slow', 'fast'];
const CARS = Object.fromEntries(CAR_NAMES.map((n) => [n, ALL_CARS[n]]));
const EXTRA_SEEDS = Number(flag('--seeds')) || 0;
const HEATS = [1, 3, 5];
const MAX_ROUTE_MS = 20;

const STUB = [
  'export class AssetsService {} export class GraphicsService {} export class VehicleFactoryService {}',
  'export class CityService {} export class AudioService {}',
  'export class GameStateService {} export class VisibilityService {}',
  'export class TrafficService {} export class PoliceService {}',
  'export class RunService {} export class MissionService {}',
  'export class CatalogService {} export class SettingsService {}',
].join(' ');
const stubs = {
  name: 'service-stubs',
  setup(b) {
    b.onResolve({ filter: /services\/[a-z-]+\.service$|(?:^|\/)assets\.service$/ }, (a) => ({ path: a.path, namespace: 'svcstub' }));
    b.onLoad({ filter: /.*/, namespace: 'svcstub' }, () => ({ contents: STUB }));
  },
};

async function main() {
  const built = await esbuild.build({
    entryPoints: [path.join(ROOT, 'tools/street-police/soak-harness.ts')],
    bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'error',
    tsconfig: path.join(ROOT, 'tsconfig.app.json'),
    plugins: [stubs],
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', built.outputFiles[0].text)(mod, mod.exports, require);
  const H = mod.exports;
  const SEEDS = [...H.MAIN_SEEDS];
  for (let i = 1; i <= EXTRA_SEEDS; i++) SEEDS.push(((i * 0x9e3779b1) >>> 0).toString(16).padStart(8, '0').repeat(4));

  if (MATRIX) {
    console.log('heat car  trail mean/std  close mean/max/%>2  speed/ghost  max/top  cone spawns');
    for (const heat of HEATS) {
      for (const [car, { playerTop, ghostSpeed }] of Object.entries(CARS)) {
        const classes = {};
        let runs = 0, escapes = 0, escapeSum = 0, bustedTotal = 0;
        const t = { trailN: 0, trailSum: 0, trailSq: 0, frames: 0, closeSum: 0, closeMax: 0, closeOver2: 0, speedRatioN: 0, speedRatioSum: 0, topRatioMax: 0, spawns: 0, coneSpawns: 0 };
        for (const seed of SEEDS) {
          const run = H.policeSoakRun(seed, SECONDS, undefined, REGION, { heat, ghostSpeed, playerTop });
          runs++; bustedTotal += run.bustedSeconds;
          if (run.escapedAt !== null) { escapes++; escapeSum += run.escapedAt; }
          const m = run.metrics;
          for (const k of Object.keys(t)) t[k] = k.endsWith('Max') ? Math.max(t[k], m[k]) : t[k] + m[k];
          for (const [type, cm] of Object.entries(m.classes)) {
            const sum = classes[type] ??= { spawns: 0, trailN: 0, trailSum: 0, topN: 0, topSum: 0, topMax: 0, stuns: 0, kills: 0, bustedN: 0, bustedSum: 0 };
            for (const k of Object.keys(sum)) sum[k] = k.endsWith('Max') ? Math.max(sum[k], cm[k]) : sum[k] + cm[k];
          }
        }
        console.log(`${heat} ${car} escape ${escapes}/${runs} mean escape ${escapes ? (escapeSum / escapes).toFixed(0) + 's' : '-'} mean busted ${(bustedTotal / runs).toFixed(1)}s`);
        const mean = t.trailSum / t.trailN;
        const std = Math.sqrt(Math.max(0, t.trailSq / t.trailN - mean * mean));
        console.log(`${heat}    ${car.padEnd(4)} ${mean.toFixed(1)}/${std.toFixed(1)}  ${(t.closeSum / t.frames).toFixed(2)}/${t.closeMax}/${(100 * t.closeOver2 / t.frames).toFixed(1)}%  ${(t.speedRatioSum / t.speedRatioN).toFixed(2)}  ${t.topRatioMax.toFixed(2)}  ${t.coneSpawns}/${t.spawns}  (n ${t.trailN}, frames ${t.frames})`);
        for (const [type, c] of Object.entries(classes).sort(([a], [b]) => a.localeCompare(b))) {
          const share = t.spawns ? (100 * c.spawns / t.spawns).toFixed(0) : '-';
          const trail = c.trailN ? (c.trailSum / c.trailN).toFixed(1) : '-';
          const top = c.topN ? `${(c.topSum / c.topN).toFixed(2)}/${c.topMax.toFixed(2)}` : '-';
          const busted = c.bustedN ? `${(c.bustedSum / c.bustedN).toFixed(0)}s x${c.bustedN}` : '-';
          console.log(`         ${type.padEnd(15)} share ${share}%  trail ${trail}  speed/top mean/max ${top}  stuns ${c.stuns}  kills ${c.kills}  first busted ${busted}`);
        }
      }
    }
    process.exit(0);
  }

  let failures = 0;
  for (const seed of SEEDS) {
    const r = H.policeSoakRun(seed, SECONDS, undefined, REGION);
    const problems = [];
    if (r.nan) problems.push('NaN');
    if (!r.spawned) problems.push('no cop spawned');
    if (!r.sightings) problems.push('no sighting');
    if (r.routeMaxMs > MAX_ROUTE_MS) problems.push(`route>${MAX_ROUTE_MS}ms`);
    console.log(`${seed.slice(0, 6)} cops ${r.spawned} (max ${r.maxCops}) chase ${r.chaseSeconds.toFixed(1)}s sightings ${r.sightings} busted ${r.bustedSeconds.toFixed(1)}s despawns ${r.despawned} recycles ${r.recycled} reverses ${r.reverses} destroyed ${r.destroyed} NaN ${r.nan} routeMax ${r.routeMaxMs.toFixed(2)}ms/${r.routeBuilds} traffic spawned ${r.traffic.spawned} evicted ${r.traffic.evicted}${problems.length ? '  FAIL ' + problems.join(',') : ''}`);
    if (problems.length) failures++;
  }
  process.exit(failures ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
