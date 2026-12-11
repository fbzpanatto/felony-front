const { buildSync } = require('esbuild');
const path = require('node:path');

const output = process.argv[2];
if (!output || process.argv.length !== 3) throw new Error('Usage: node build-world.cjs <world.cjs>');
buildSync({
  entryPoints: [path.join(__dirname, 'world-worker.ts')],
  bundle: true, platform: 'node', target: 'node22', format: 'cjs',
  define: { 'import.meta.url': 'streetBundleUrl' },
  banner: { js: "const streetBundleUrl = require('node:url').pathToFileURL(__filename).href;" },
  tsconfig: path.join(__dirname, '../../tsconfig.app.json'), outfile: path.resolve(output),
});
