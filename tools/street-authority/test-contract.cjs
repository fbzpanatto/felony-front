const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { buildSync } = require('esbuild');

const temp = mkdtempSync(path.join(tmpdir(), 'street-contract-'));
const world = path.join(temp, 'world.cjs');
const payload = path.join(temp, 'payload.cjs');
try {
  buildSync({
    entryPoints: [path.join(__dirname, 'payload.contract.ts')],
    platform: 'node', bundle: true, outfile: payload,
  });
  execFileSync(process.execPath, [path.join(__dirname, 'build-world.cjs'), world], { stdio: 'inherit' });
  execFileSync(process.execPath, ['--test', payload, 'campos.test.cjs', 'highway.test.cjs'], {
    cwd: __dirname, stdio: 'inherit', env: { ...process.env, STREET_WORLD: world },
  });
} finally {
  rmSync(temp, { recursive: true, force: true });
}
