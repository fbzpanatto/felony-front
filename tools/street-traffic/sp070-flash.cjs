/**
 * SP-070 trailing-edge flash repro and density probe: drives a ghost on the eastbound carriageway at 8/20/30/38/45 m/s with an iso camera + BatchCuller and counts
 * short lives, promote/remove cycles, removals in view, on-screen flashes (<=3 frames) and promotions rendered off the road height. Exits 1 if any is > 0.
 * Usage: node tools/street-traffic/sp070-flash.cjs [seconds=60]
 */
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..', '..');
const SECONDS = Number(process.argv[2]) || 60;
const SPEEDS = [8, 20, 30, 38, 45];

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

globalThis.fetch = async (url) => {
  const file = path.join(ROOT, 'public', String(url).replace(/^\//, ''));
  if (!fs.existsSync(file)) return { ok: false, status: 404, json: async () => null };
  const text = fs.readFileSync(file, 'utf8');
  return { ok: true, status: 200, json: async () => JSON.parse(text) };
};

async function main() {
  const built = await esbuild.build({
    entryPoints: [path.join(ROOT, 'tools/street-traffic/sp070-flash.ts')],
    bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'error',
    tsconfig: path.join(ROOT, 'tsconfig.app.json'),
    plugins: [stubs],
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', built.outputFiles[0].text)(mod, mod.exports, require);
  const world = await mod.exports.loadWorld();
  let bad = 0;
  for (const speed of SPEEDS) {
    const r = mod.exports.flashRun(world, speed, SECONDS);
    const fail = r.shortLives || r.cycles || r.removedInView || r.flashes || r.yOffsets;
    console.log(`${speed} m/s visible avg ${r.visibleAvg.toFixed(1)} empty ${r.emptyPct.toFixed(1)}% <=1 ${r.atMostOnePct.toFixed(1)}% promotions ${r.promotions} (a)short<60f ${r.shortLives} (b)cycles ${r.cycles} (c)removedInView ${r.removedInView} (d)flash<=3f ${r.flashes} (poppedIn ${r.poppedIn}) yOffset>0.5m ${r.yOffsets} removals ${JSON.stringify(r.paths)}${fail ? '  FAIL' : ''}`);
    if (fail) bad++;
  }
  process.exit(bad ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
