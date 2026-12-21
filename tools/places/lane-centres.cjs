// Traffic lane paths against painted lane centres: node tools/places/lane-centres.cjs [sao-paulo|campos-town]
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const repo = path.resolve(__dirname, '../..');
const outfile = path.join(__dirname, 'campos-town', 'out', 'lane-centres.cjs');
buildSync({
  stdin: { contents: `
    export * from './src/app/services/places/campos-town/town-road';
    export * from './src/app/services/places/campos-town/town-walls';
    export * from './src/app/services/places/campos-town/town-grade';
    export * from "./src/app/services/places/campos-town/town-pack";
    export { loadTown } from './src/app/services/places/campos-town/town-loader';
    export { loadSaoPaulo, saoPauloTrafficSteps } from './src/app/services/places/sao-paulo/sao-paulo-world';
    export { pursuitSteps } from './src/app/services/places/campos-town/town-pursuit';
    export { drain } from './src/app/services/city/street-pacer';`, resolveDir: repo },
  bundle: true, platform: 'node', outfile, logLevel: 'error', loader: { '.glsl': 'text' },
});
globalThis.fetch = async url => {
  const file = path.join(repo, 'public', decodeURI(String(url)));
  return { ok: fs.existsSync(file), status: 404, json: async () => JSON.parse(fs.readFileSync(file)),
    arrayBuffer: async () => fs.readFileSync(file).buffer };
};
const { TownBarriers, TownGrade, townRoad, loadTown, loadSaoPaulo, saoPauloTrafficSteps, pursuitSteps, drain } = require(outfile);

async function main(place) {
  const world = place === 'sao-paulo' ? await loadSaoPaulo() : await loadTown();
  const top = world.origin;
  const graph = place === 'sao-paulo' ? drain(saoPauloTrafficSteps(world)).graph : drain(pursuitSteps(world)).traffic;
  const cells = new Map(), CELL = 10;
  const cellOf = (x, z) => Math.floor(x / CELL) * 100000 + Math.floor(z / CELL);
  for (const pack of [world.pack, ...world.levels]) {
    const grade = pack === world.pack ? world.grade : new TownGrade(pack);
    for (const { i, j } of pack.manifest.tiles) {
      const tile = pack.tile(i, j);
      if (!pack.spans(tile).size) continue;
      const road = drain(townRoad(pack, tile, new TownBarriers(), undefined, grade));
      for (const k of road.spans) {
        const a = road.sections[k], b = road.sections[k + 1];
        if (a.layout.lanes < 2) continue;
        const seg = { a, b, w: road.laneWidth(a), oneWay: a.layout.travelLanes === a.layout.lanes };
        for (const s of [a, b, { p: { x: (a.p.x + b.p.x) / 2, z: (a.p.z + b.p.z) / 2 } }]) {
          const key = cellOf(s.p.x, s.p.z);
          (cells.get(key) ?? cells.set(key, []).get(key)).push(seg);
        }
      }
    }
  }
  const stats = new Map();
  for (const lane of graph.paths) {
    if (lane.kind !== 'lane') continue;
    const length = lane.cum.at(-1);
    for (let k = 0; k < lane.xs.length; k++) {
      if (lane.cum[k] < 15 || length - lane.cum[k] < 15) continue;
      const x = lane.xs[k] - top.x, y = lane.ys[k] - top.y, z = lane.zs[k] - top.z;
      let best = null;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        for (const seg of cells.get(cellOf(x + di * CELL, z + dj * CELL)) ?? []) {
          const { a, b } = seg, ux = b.p.x - a.p.x, uz = b.p.z - a.p.z, len2 = ux * ux + uz * uz;
          if (!len2) continue;
          const t = ((x - a.p.x) * ux + (z - a.p.z) * uz) / len2;
          if (t < -.05 || t > 1.05) continue;
          const lat = (x - a.p.x) * a.tz - (z - a.p.z) * a.tx;
          if (Math.abs(lat) > a.radius + .5) continue;
          const score = Math.abs(y - a.p.y) * 4 + Math.abs(lat) * .01;
          if (!best || score < best.score) best = { seg, lat, score };
        }
      }
      if (!best || best.score > 8) continue;
      const { seg: { a, w, oneWay }, lat } = best;
      const { lanes, travelLanes } = a.layout;
      const centres = Array.from({ length: lanes }, (_, n) => a.divider + (n + .5 - travelLanes) * w);
      const lines = Array.from({ length: lanes - 1 }, (_, n) => a.divider + (n + 1 - travelLanes) * w).filter(p => !oneWay ? p !== a.divider : true);
      const off = Math.min(...centres.map(c => Math.abs(lat - c)));
      const onLine = Math.min(...lines.map(c => Math.abs(lat - c)), 9) < .5;
      const key = `${oneWay ? '1w' : '2w'}${lanes}`;
      const s = stats.get(key) ?? stats.set(key, { n: 0, off: 0, line: 0, worst: 0, at: null }).get(key);
      s.n++;
      if (off > .3) s.off++;
      if (onLine) s.line++;
      if (off > s.worst) { s.worst = off; s.at = [Math.round(x), Math.round(z)]; }
    }
  }
  console.log(place);
  for (const [key, s] of [...stats].sort()) {
    console.log(`  ${key}: ${s.n} samples, >0.3 m off centre ${(100 * s.off / s.n).toFixed(1)}%, on a dashed line ${(100 * s.line / s.n).toFixed(1)}%, worst ${s.worst.toFixed(2)} m at ${s.at}`);
  }
  return stats;
}

(async () => {
  const places = process.argv.slice(2);
  for (const place of places.length ? places : ['sao-paulo', 'campos-town']) await main(place);
})();
