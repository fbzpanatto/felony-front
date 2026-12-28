const { buildSync } = require('esbuild');
const fs = require('node:fs');
const path = require('node:path');
const { streetPack } = require('./street-manifest.cjs');

function placePacks() {
  const packs = {};
  for (const folder of ['sp070/v3', 'taubate/v1', 'sp123/v1', 'campos-town/v1', 'sao-paulo/v1']) {
    const dir = path.join(__dirname, '../../public/assets/places', folder);
    for (const name of fs.readdirSync(dir).filter(name => name.endsWith('.json')).sort()) {
      const data = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
      packs[`/assets/places/${folder}/${name}`] = streetPack(folder, name, data);
    }
  }
  return packs;
}

const option = process.argv[2];
const local = option === '--local';
const output = local ? '../felony-backend/runtime/street-world.cjs' : option;
if (!output || process.argv.length !== 3) throw new Error('Usage: node build-world.cjs <world.cjs|--local|--version>');
const build = buildSync({
  write: false,
  preserveSymlinks: true,
  metafile: true,
  alias: { three: 'three/src/Three.Core.js' },
  entryPoints: [path.join(__dirname, 'world-worker.ts')],
  bundle: true, platform: 'node', target: 'node22', format: 'cjs',
  define: {
    'import.meta.url': 'streetBundleUrl',
    PLACE_PACKS: JSON.stringify(placePacks()),
    // The old city left the game: its boxes would stop players on the streets of São Paulo that stand there now.
    COLLISION_BOUNDS: JSON.stringify({ seed: require('./collision-bounds.json').seed, tiles: {} }),
  },
  banner: { js: "const streetBundleUrl = require('node:url').pathToFileURL(__filename).href;" },
  tsconfig: path.join(__dirname, '../../tsconfig.app.json'),
});

for (const input of Object.keys(build.metafile.inputs)) {
  if (/src\/app\/services\/(vehicles|graphics)\//.test(input)
      || input.endsWith('/sp070/sp070-sites-mesh.ts')
      || input.endsWith('/real-road/kilometer-signs.ts')
      || /src\/app\/models\/(constants|city-levels|perf-probe|road-markings|vehicle-paints|vehicle-liveries)\.ts$/.test(input)
      || /\/campos-town\/(town-passengers|passenger-batch|town-parks|town-markings|park-surfaces|neighborhood-squares|town-light-surface)\.ts$/.test(input)) {
    throw new Error(`Presentation dependency in street world: ${input}. Import only the shared gameplay data.`);
  }
}

const bundle = build.outputFiles[0].text;
const version = require('node:crypto').createHash('sha256').update(bundle).digest('hex').slice(0, 24);
if (local || option === '--version') {
  const file = path.resolve(__dirname, '../../src/app/services/game/street-version.ts');
  const source = `export const STREET_VERSION = '${version}';\n`;
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== source) fs.writeFileSync(file, source);
}
if (option !== '--version' && (!local || fs.existsSync('../felony-backend/src/services/street-world-worker.ts'))) {
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const runtime = bundle.replace('__STREET_WORLD_VERSION__', version);
  if (!local || !fs.existsSync(output) || fs.readFileSync(output, 'utf8') !== runtime) fs.writeFileSync(output, runtime);
}
