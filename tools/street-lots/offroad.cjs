/**
 * Package G probe: drives player cars perpendicular from the road into sampled lots and reports invisible-wall
 * stops, building penetrations and steady speed per surface.
 *
 * Usage: node tools/street-lots/offroad.cjs <label>   (writes .phase-notes/out/offroad-<label>.txt)
 */
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..', '..');
const label = process.argv[2] || 'run';

const STUB = [
  "import { STOP_BAR, SIGNAL, STREET_LAMP } from './src/app/services/graphics/signal-lamp-geometry';",
  'export class GraphicsService { static STOP_BAR = STOP_BAR; static SIGNAL = SIGNAL; static STREET_LAMP = STREET_LAMP; static BUSH_VARIANTS = 4; }',
  'export class AssetsService {} export class VehicleFactoryService {}',
  'export class CityService {} export class AudioService {}',
  'export class GameStateService {} export class VisibilityService {}',
  'export class TrafficService {} export class PoliceService {}',
  'export class RunService {} export class MissionService {}',
  'export class CatalogService {} export class SettingsService {}',
].join(' ');
const stubs = {
  name: 'service-stubs',
  setup(b) {
    b.onResolve({ filter: /services\/[a-z-]+\.service$|(?:^|\/)[a-z-]+\.service$/ }, (a) => ({ path: a.path, namespace: 'svcstub' }));
    b.onLoad({ filter: /.*/, namespace: 'svcstub' }, () => ({ contents: STUB, resolveDir: ROOT }));
  },
};

async function main() {
  const built = await esbuild.build({
    entryPoints: [path.join(ROOT, 'tools/street-lots/offroad-harness.ts')],
    bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'error',
    tsconfig: path.join(ROOT, 'tsconfig.app.json'),
    plugins: [stubs],
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', built.outputFiles[0].text)(mod, mod.exports, require);
  const lines = [];
  const seeds = process.env.PROBE_SEEDS ? process.env.PROBE_SEEDS.split(',') : mod.exports.MAIN_SEEDS;
  if (process.env.PROBE_STEADY) {
    for (const r of mod.exports.steadyAll()) console.log(r.type.padEnd(10), (r.paving / r.asphalt).toFixed(2), (r.grass / r.asphalt).toFixed(2));
    return;
  }
  if (process.env.PROBE_AUDIT) {
    console.log(JSON.stringify(mod.exports.modelledWithoutSolid(process.env.PROBE_AUDIT), null, 1));
    return;
  }
  if (process.env.PROBE_SCAN) {
    for (let i = 1; i <= Number(process.env.PROBE_SCAN); i++) {
      const seed = (i * 2654435761 >>> 0).toString(16).padStart(8, '0').repeat(4);
      console.log(seed, mod.exports.landmarkKinds(seed));
    }
    return;
  }
  for (const mode of ['before', 'after']) {
    for (const seed of seeds) {
      const r = mod.exports.seedReport(seed, mode);
      lines.push(`${mode.padEnd(6)} ${seed.slice(0, 8)} trials ${r.trials} contact ${r.contactTrials} invisibleStops ${r.invisibleStops} penetrations ${r.penetrations}`);
      if (mode === 'after') {
        lines.push(`   placements without solid at center: ${JSON.stringify(r.holes)}`);
        lines.push(`   water interior points ${r.waterPoints} without solid ${r.waterUncovered}`);
        lines.push(`   landmarks without solid at center: ${r.landmarkHoles.join(', ') || 'none'}`);
      }
    }
  }
  for (const r of mod.exports.steadySpeeds()) {
    const pct = (v) => `${(100 * v / r.asphalt).toFixed(0)}%`;
    lines.push(`steady ${r.type.padEnd(7)} asphalt ${r.asphalt.toFixed(1)} paving ${r.paving.toFixed(1)} (${pct(r.paving)}) grass ${r.grass.toFixed(1)} (${pct(r.grass)})`);
  }
  const out = path.join(ROOT, '.phase-notes', 'out');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, `offroad-${label}.txt`), lines.join('\n') + '\n');
  console.log(lines.join('\n'));
}

main().catch((e) => { console.error(e); process.exit(1); });
