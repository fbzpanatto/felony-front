const { buildSync } = require('esbuild');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');

const dir = mkdtempSync(path.join(tmpdir(), 'road-surfaces-'));
const outfile = path.join(dir, 'check.cjs');
try {
  buildSync({
    entryPoints: [path.join(__dirname, 'check.ts')],
    define: { 'import.meta.url': JSON.stringify(require('node:url').pathToFileURL(outfile).href) }, bundle: true, platform: 'node', outfile,
  });
  require(outfile);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
