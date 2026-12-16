const { buildSync } = require('esbuild');
buildSync({
  entryPoints: ['tools/drift/worker.ts'], bundle: true, platform: 'node', target: 'node22', format: 'cjs',
  outfile: process.argv[2] || '../felony-backend/runtime/drift.cjs',
});
