const { buildSync } = require('esbuild');
const { existsSync, readFileSync } = require('node:fs');

const target = '../felony-backend/runtime/drift.cjs';
const option = process.argv[2];
if (option === '--local' && !existsSync('../felony-backend/src/services/drift-replay.ts')) process.exit(0);

const check = option === '--check';
const outfile = check || option === '--local' ? target : option || target;
const build = buildSync({
  entryPoints: ['tools/drift/worker.ts'], bundle: true, platform: 'node', target: 'node22', format: 'cjs',
  outfile, write: !check,
});
if (check && (!existsSync(target) || !readFileSync(target).equals(build.outputFiles[0].contents))) {
  throw new Error('Drift runtime missing or outdated. Run npm run build:drift.');
}
