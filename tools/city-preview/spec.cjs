#!/usr/bin/env node
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join(__dirname, 'out');
const names = process.argv.length > 2 ? process.argv.slice(2) : ['shophouse', 'cultural-buildings', 'storefront-pilot', 'corner-courtyard'];
const Jasmine = require(path.join(ROOT, 'node_modules/jasmine-core'));
const jasmine = Jasmine.boot(Jasmine);
const env = jasmine.getEnv();
let failed = 0;
let total = 0;
env.addReporter({
  specDone: result => {
    total++;
    if (result.status !== 'failed') return;
    failed++;
    console.log('FAILED', result.fullName);
    for (const failure of result.failedExpectations.slice(0, 4)) console.log('   ', failure.message.slice(0, 300));
  },
  jasmineDone: () => {
    console.log(`TOTAL ${total} FAILED ${failed}`);
    process.exitCode = failed ? 1 : 0;
  },
});
const store = new Map();
globalThis.localStorage ??= { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k), clear: () => store.clear() };
env.configure({ random: false });
for (const name of names) {
  const file = path.join(OUT, `${name}.spec.cjs`);
  execFileSync(path.join(ROOT, 'node_modules/.bin/esbuild'), [
    path.join(ROOT, 'src/app/services/city', `${name}.spec.ts`), '--bundle', '--platform=node', '--format=cjs', '--log-level=error', '--define:import.meta.url="file:///stub/"', `--outfile=${file}`,
  ], { stdio: 'inherit', cwd: ROOT });
  require(file);
}
env.execute();
