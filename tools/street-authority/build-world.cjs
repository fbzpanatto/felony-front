const { buildSync } = require('esbuild');
const fs = require('node:fs');
const path = require('node:path');

function placePacks() {
  const packs = {};
  for (const folder of ['sp070/v3', 'taubate/v1', 'sp123/v1', 'campos-town/v1']) {
    const dir = path.join(__dirname, '../../public/assets/places', folder);
    for (const name of fs.readdirSync(dir).filter(name => name.endsWith('.json')).sort()) {
      packs[`/assets/places/${folder}/${name}`] = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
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
  entryPoints: [path.join(__dirname, 'world-worker.ts')],
  bundle: true, platform: 'node', target: 'node22', format: 'cjs',
  define: {
    'import.meta.url': 'streetBundleUrl',
    PLACE_PACKS: JSON.stringify(placePacks()),
    COLLISION_BOUNDS: JSON.stringify(require('./collision-bounds.json')),
  },
  banner: { js: "const streetBundleUrl = require('node:url').pathToFileURL(__filename).href;" },
  tsconfig: path.join(__dirname, '../../tsconfig.app.json'),
});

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
