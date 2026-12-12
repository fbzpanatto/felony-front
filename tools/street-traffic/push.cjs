/**
 * Vehicle-vs-vehicle push sim: a coasting player hits a parked StreetTraffic car on a real lane and the
 * target displacement, yaw change, settle time and recycling are tabulated over 6 s.
 *
 * Usage: node tools/street-traffic/push.cjs <label>   (writes .phase-notes/out/push-<label>.txt)
 */
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..', '..');
const label = process.argv[2] || 'run';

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
    b.onResolve({ filter: /services\/[a-z-]+\.service$|(?:^|\/)[a-z-]+\.service$/ }, (a) => ({ path: a.path, namespace: 'svcstub' }));
    b.onLoad({ filter: /.*/, namespace: 'svcstub' }, () => ({ contents: STUB }));
  },
};

async function main() {
  const built = await esbuild.build({
    entryPoints: [path.join(ROOT, 'tools/street-traffic/push-harness.ts')],
    bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'error',
    tsconfig: path.join(ROOT, 'tsconfig.app.json'),
    plugins: [stubs],
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', built.outputFiles[0].text)(mod, mod.exports, require);
  const lines = [];
  for (const c of mod.exports.PUSH_CASES) {
    const r = mod.exports.pushRun(c);
    const deg = (r.yaw * 180 / Math.PI).toFixed(0);
    lines.push(`${r.label.padEnd(32)} disp ${r.displacement.toFixed(2).padStart(6)} m  yaw ${r.yaw.toFixed(2).padStart(5)} rad (${deg.padStart(4)} deg)  settle ${r.settle.toFixed(2).padStart(5)} s  recycled ${r.recycled}  nan ${r.nan}  player yaw ${r.playerYaw.toFixed(2)} speed ${r.playerSpeed.toFixed(1)}  maxFrame ${r.maxJump.toFixed(3)} m`);
  }
  const out = path.join(ROOT, '.phase-notes', 'out');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, `push-${label}.txt`), lines.join('\n') + '\n');
  console.log(lines.join('\n'));
}

main().catch((e) => { console.error(e); process.exit(1); });
