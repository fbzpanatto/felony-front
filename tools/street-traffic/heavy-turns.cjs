/**
 * Bus and truck through every tight town junction turn (>= ~50 deg), driven by the real street driver.
 * Counts body samples off the pavement and turns not finished in 40 s.
 *
 * Usage: node tools/street-traffic/heavy-turns.cjs [sao-paulo|campos-town ...]
 */
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..', '..');
globalThis.fetch = async url => {
  const file = path.join(ROOT, 'public', decodeURI(String(url)));
  return { ok: fs.existsSync(file), status: 404, json: async () => JSON.parse(fs.readFileSync(file)),
    arrayBuffer: async () => fs.readFileSync(file).buffer };
};

async function main() {
  const built = await esbuild.build({
    entryPoints: [path.join(ROOT, 'tools/street-traffic/heavy-turns-harness.ts')],
    bundle: true, format: 'cjs', platform: 'node', write: false, logLevel: 'error',
    tsconfig: path.join(ROOT, 'tsconfig.app.json'), loader: { '.glsl': 'text' },
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', built.outputFiles[0].text)(mod, mod.exports, require);
  const places = process.argv.slice(2).filter(a => !a.startsWith('--'));
  for (const place of places.length ? places : ['sao-paulo', 'campos-town']) {
    const r = await mod.exports.heavyTurns(place);
    console.log(`${place}: ${r.connectors} turns >= 50 deg, too tight ${JSON.stringify(r.tight)}`);
    for (const type of ['bus', 'truck']) for (const side of ['right', 'left']) {
      const runs = r.runs.filter(x => x.type === type && x.side === side);
      const kerb = runs.filter(x => x.offroad > 0), stuck = runs.filter(x => !x.done);
      console.log(`  ${type} ${side}: ${runs.length} driven, ${kerb.length} touch the kerb (inner ${kerb.filter(x => x.inner).length}, outer ${kerb.filter(x => x.outer).length}), ${stuck.length} not finished`);
      for (const x of [...kerb].sort((a, b) => b.offroad - a.offroad).slice(0, 3)) console.log(`    worst ${x.offroad} samples (inner ${x.inner}, outer ${x.outer}), radius ${x.radius.toFixed(1)} at ${x.x},${x.z}`);
    }
  }
}

main().catch(e => { console.error(e); process.exit(1); });
