const { buildSync } = require('esbuild');
const Module = require('node:module');
const path = require('node:path');

const build = buildSync({
  entryPoints: [path.join(__dirname, 'measure.ts')], bundle: true, platform: 'node', target: 'node22', format: 'cjs', write: false,
});
const bundle = new Module(path.join(__dirname, 'measure.bundle.cjs'));
bundle.paths = module.paths;
bundle._compile(build.outputFiles[0].text, bundle.id);
