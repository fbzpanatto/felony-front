/**
 * River bridge deck probe: builds the real river tiles and the real lifted asphalt, then sweeps a sedan and a bus
 * over every span in both headings and prints how far the rideStreetDeck wheels sit from the rendered surface.
 *
 * Usage: node tools/street-river/deck-probe.cjs [seed...]
 */
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..', '..');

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
    entryPoints: [path.join(__dirname, process.argv.includes('--preview') ? 'preview.ts' : 'deck-probe.ts')],
    bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'error',
    tsconfig: path.join(ROOT, 'tsconfig.app.json'),
    plugins: [stubs],
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', built.outputFiles[0].text)(mod, mod.exports, require);
  const seeds = process.argv.slice(2).filter(arg => arg !== '--preview');
  mod.exports.probe(seeds.length ? seeds : mod.exports.DEFAULT_SEEDS);
}

main().catch((e) => { console.error(e); process.exit(1); });
