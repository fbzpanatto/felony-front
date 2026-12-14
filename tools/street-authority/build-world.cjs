const { buildSync } = require('esbuild');
const fs = require('node:fs');
const path = require('node:path');

function sp070Pack() {
  const dir = path.join(__dirname, '../../public/assets/places/sp070/v3');
  return Object.fromEntries(fs.readdirSync(dir).filter(name => name.endsWith('.json'))
    .map(name => [name, JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'))]));
}

const output = process.argv[2];
if (!output || process.argv.length !== 3) throw new Error('Usage: node build-world.cjs <world.cjs>');
buildSync({
  entryPoints: [path.join(__dirname, 'world-worker.ts')],
  bundle: true, platform: 'node', target: 'node22', format: 'cjs',
  define: { 'import.meta.url': 'streetBundleUrl', SP070_PACK: JSON.stringify(sp070Pack()) },
  banner: { js: "const streetBundleUrl = require('node:url').pathToFileURL(__filename).href;" },
  tsconfig: path.join(__dirname, '../../tsconfig.app.json'), outfile: path.resolve(output),
});
