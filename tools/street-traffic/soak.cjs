/**
 * Street city traffic soak: drives the real StreetTraffic on the lane graph of the three main seeds
 * (ghost player driving the graph, then a parked player with a dense population) and prints the
 * counters per seed. A dedicated sedan exercises a dead-end approach on maps with a U-turn. Exits 1 on NaN, evicted/spawned > 5%, or no U-turn / ring entry where the seed has one.
 *
 * Usage: node tools/street-traffic/soak.cjs [seconds] [--region] [--baseline] [--distribution [--max-zoom]] [--stream]
 * --density runs one ghost stream pass with DENSITY_HOUR (off|peak|<hour>), DENSITY_HEAT, DENSITY_WAVE env and logs the traffic budget/promotion funnel every 5 s.
 * --stream drives a 5x5 tile atlas (lane-atlas.ts) with tiles added and removed along the way, StreetPolice included.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..', '..');
const args = process.argv.slice(2);
const SECONDS = Number(args.find(arg => !arg.startsWith('--'))) || 600;
const BASELINE = args.includes('--baseline');
const REGION = args.includes('--region');
const DISTRIBUTION = args.includes('--distribution');
const STREAM = args.includes('--stream') || args.includes('--density');
const DENSITY = args.includes('--density');
const MAX_EVICTED_SHARE = 0.05;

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
    entryPoints: [path.join(ROOT, DISTRIBUTION ? 'tools/street-traffic/distribution.ts' : STREAM ? 'tools/street-traffic/stream-harness.ts' : 'tools/street-traffic/soak-harness.ts')],
    bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'error',
    tsconfig: path.join(ROOT, 'tsconfig.app.json'),
    plugins: [stubs],
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', built.outputFiles[0].text)(mod, mod.exports, require);
  const H = mod.exports;

  if (DISTRIBUTION) return H.distribution(SECONDS, args.includes('--max-zoom'));

  if (STREAM) {
    const prefix = `s3-stream-cache-${H.STREAM_SEED.slice(0, 6)}-`;
    const name = `${prefix}${crypto.createHash('sha1').update(built.outputFiles[0].text).digest('hex').slice(0, 12)}.v8`;
    const dir = path.join(ROOT, '.phase-notes');
    fs.mkdirSync(dir, { recursive: true });
    for (const old of fs.readdirSync(dir)) if (old.startsWith(prefix) && old !== name) fs.unlinkSync(path.join(dir, old));
    const cache = path.join(dir, name);
    if (DENSITY) {
      const { offPeak, peak } = H.hoursOfRush();
      const raw = process.env.DENSITY_HOUR ?? 'off';
      const hour = raw === 'off' ? offPeak : raw === 'peak' ? peak : Number(raw);
      const opts = { hour, heat: Number(process.env.DENSITY_HEAT ?? 0), wave: Number(process.env.DENSITY_WAVE ?? 13) };
      H.streamSoak(H.STREAM_SEED, SECONDS, true, cache, opts);
      process.exit(0);
    }
    let bad = 0;
    for (const moving of [true, false]) {
      const r = H.streamSoak(H.STREAM_SEED, SECONDS, moving, cache);
      const share = r.spawned ? r.evicted / r.spawned : 0;
      const problems = [];
      if (r.nan) problems.push('NaN');
      if (share > MAX_EVICTED_SHARE) problems.push('evicted>5%');
      if (r.stitchMisses) problems.push('stitchMisses');
      if (r.droppedInView) problems.push('droppedInView');
      if (r.gate.mismatched || r.gate.edgeBad || r.gate.nodeBad) problems.push('gate');
      console.log(`${H.STREAM_SEED.slice(0, 6)} ${moving ? 'ghost' : 'dense'} spawned ${r.spawned} evicted ${r.evicted} (${(share * 100).toFixed(1)}%) gridlocks ${r.gridlocks} redStops ${r.redStops} overlaps ${r.overlaps} deck ${r.deckCars} cars/${r.deckSamples} samples y<=${r.deckMaxY.toFixed(1)} maxCars ${r.maxCars} cops ${r.copsSpawned}/${r.maxCops} chase ${r.chaseSeconds.toFixed(0)}s`);
      console.log(`  stitchMisses ${r.stitchMisses} unstitchedPorts ${r.unstitchedPorts} droppedInView ${r.droppedInView} adds ${r.adds} removes ${r.removes} crossed ${r.tilesCrossed} version ${r.version}`);
      console.log(`  avgStepMs ${JSON.stringify(Object.fromEntries(Object.entries(r.avgStepMs).map(([k, v]) => [k, +v.toFixed(3)])))}`);
      console.log(`  maxStepMs ${JSON.stringify(Object.fromEntries(Object.entries(r.maxStepMs).map(([k, v]) => [k, +v.toFixed(2)])))} maxActivationStep ${r.maxActivationStepMs.toFixed(2)}`);
      console.log(`  gate ${JSON.stringify(r.gate)}${problems.length ? '  FAIL ' + problems.join(',') : ''}`);
      if (problems.length) bad++;
    }
    process.exit(bad ? 1 : 0);
  }

  let failures = 0;
  for (const seed of H.MAIN_SEEDS) {
    const rows = ['ghost', 'dense'].map((mode) => H.soakRun(seed, mode, SECONDS, undefined, !BASELINE, REGION));
    if (rows[0].hasUturn) rows.push(H.soakRun(seed, 'uturn', 30, undefined, !BASELINE, REGION));
    for (const r of rows) {
      const share = r.spawned ? r.evicted / r.spawned : 0;
      const problems = [];
      if (r.mode === 'uturn' && r.uTurns === 0) problems.push('no U-turn completed');
      if (r.nan) problems.push('NaN');
      if (share > MAX_EVICTED_SHARE) problems.push('evicted>5%');
      if (r.mode === 'uturn') console.log(`${seed.slice(0, 6)} uturn completed ${r.uTurns}${problems.length ? '  FAIL ' + problems.join(',') : ''}`);
      else console.log(`${seed.slice(0, 6)} ${r.mode.padEnd(5)} spawned ${r.spawned} evicted ${r.evicted} (${(share * 100).toFixed(1)}%) gridlocks ${r.gridlocks} redStops ${r.redStops} signals ${r.signals} uTurns ${r.uTurns} ringIn ${r.ringIn} ringOut ${r.ringOut} overlaps ${r.overlaps} maxCars ${r.maxCars}${problems.length ? '  FAIL ' + problems.join(',') : ''}`);
      if (problems.length) failures++;
    }
    const ringIn = rows.reduce((n, r) => n + r.ringIn, 0);
    if (rows[0].hasRing && ringIn === 0) { console.log(`${seed.slice(0, 6)} FAIL no roundabout entry`); failures++; }
  }
  process.exit(failures ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
