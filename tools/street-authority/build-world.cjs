const { buildSync } = require('esbuild');
const fs = require('node:fs');
const path = require('node:path');

function placePacks() {
  const packs = {};
  for (const folder of ['sp070/v3', 'taubate/v1', 'sp123/v1', 'campos-town/v1']) {
    const dir = path.join(__dirname, '../../public/assets/places', folder);
    for (const name of fs.readdirSync(dir).filter(name => name.endsWith('.json'))) {
      packs[`/assets/places/${folder}/${name}`] = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    }
  }
  return packs;
}

const output = process.argv[2];
if (!output || process.argv.length !== 3) throw new Error('Usage: node build-world.cjs <world.cjs>');
buildSync({
  entryPoints: [path.join(__dirname, 'world-worker.ts')],
  bundle: true, platform: 'node', target: 'node22', format: 'cjs',
  define: {
    'import.meta.url': 'streetBundleUrl',
    PLACE_PACKS: JSON.stringify(placePacks()),
    COLLISION_BOUNDS: JSON.stringify(require('./collision-bounds.json')),
  },
  banner: { js: "const streetBundleUrl = require('node:url').pathToFileURL(__filename).href;" },
  tsconfig: path.join(__dirname, '../../tsconfig.app.json'), outfile: path.resolve(output),
});
