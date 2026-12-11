import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const folder = process.argv[2];
const baselineFolder = process.argv[3] ?? join(folder, 'baseline');
const denseFolder = process.argv[4] ?? join(folder, 'captures');
const load = folder => JSON.parse(readFileSync(join(folder, 'webgl2.json'), 'utf8'));
const old = load(join(folder, '../captures'));
const baseline = load(baselineFolder);
const dense = load(denseFolder);
assert.equal(baseline.bundleSha256, dense.bundleSha256);
assert.deepEqual(old.assets, dense.assets);
const sides = [-1, 1];
const dims = b => [b.maxX - b.minX, b.maxZ - b.minZ];
const area = b => dims(b).reduce((x, z) => x * z);
const sum = a => a.reduce((acc, value) => acc + value, 0);
const median = a => { const values = a.toSorted((x, y) => x - y); const n = values.length; return (values[(n - 1) >> 1] + values[n >> 1]) / 2; };
const range = a => [Math.min(...a), Math.max(...a)];
const clear = (a, b) => Math.min(a.minX - b.minX, b.maxX - a.maxX, a.minZ - b.minZ, b.maxZ - a.maxZ);
const round = n => Math.round(n * 1000) / 1000;
const streetFurniture = r => r.props.filter(p => p.kind === 'lamp' || p.kind === 'bench');
const workshop = r => r.lots.find(lot => lot.type === 'workshop');
function metrics(recipe, plots) {
  const lots = recipe.lots.filter(lot => lot.type !== 'workshop');
  const gaps = sides.flatMap(side => {
    const ordered = recipe.lots.filter(lot => Number(lot.id.split(':').at(-3)) === side).toSorted((a, b) => a.bounds.minZ - b.bounds.minZ);
    return ordered.slice(1).map(({ bounds }, i) => bounds.minZ - ordered[i].bounds.maxZ);
  });
  const heights = lots.map(lot => lot.y[1] - lot.y[0]);
  const frames = Object.fromEntries(Object.entries(recipe.screenshots).map(([id, { frame }]) => [id, { calls: frame.calls, triangles: frame.triangles }]));
  return {
    visibleAxialGapM: { median: round(median(gaps)), range: range(gaps).map(round) },
    ordinaryVisibleFrontageCoverage: round(sum(lots.map(lot => dims(lot.bounds)[1])) / sum(plots.map(lot => dims(lot.parcel)[1]))),
    ordinaryColliderAreaFraction: round(sum(lots.map(lot => area(lot.collider))) / sum(plots.map(lot => area(lot.buildable)))),
    ordinaryFloors: Object.fromEntries([1, 2, 3].map(n => [n, lots.filter(lot => lot.floors === n).length])),
    ordinaryHeightM: { median: round(median(heights)), range: range(heights).map(round) },
    treeBeds: recipe.props.filter(p => p.kind === 'tree').length,
    shrubBeds: recipe.props.filter(p => p.kind === 'shrub').length,
    supportSamples: recipe.support.length,
    frames,
  };
}
const results = dense.recipes.map((r, i) => {
  const b = baseline.recipes[i], g = old.recipes[i];
  assert.equal(b.margin, r.margin);
  for (const key of ['descriptor','workshop','lots','props','padEdges','mouths','cells','owners','mounted','support','seams','lifecycle']) assert.deepEqual(b[key], g[key]);
  const baselineGoldenPNGs = Object.entries(g.screenshots).filter(([name, record]) => b.screenshots[name].sha256 === record.sha256).length;
  assert.equal(baselineGoldenPNGs, 6);
  for (const key of ['descriptor','workshop','padEdges','mouths','cells','seams']) assert.deepEqual(r[key], b[key]);
  assert.deepEqual(streetFurniture(r), streetFurniture(b));
  assert.deepEqual(workshop(r), workshop(b));
  assert.deepEqual(r.lots.map(lot => [lot.id, lot.ownerCells]), b.lots.map(lot => [lot.id, lot.ownerCells]));
  const containment = r.envelopes.map(({ id, buildable }) => {
    const lot = r.lots.find(lot => lot.id === id);
    return { visible: clear(lot.bounds, buildable), collider: clear(lot.collider, buildable) };
  });
  assert(containment.every(lot => lot.visible > 0 && lot.collider > 0));
  const plots = r.envelopes.filter(lot => lot.id !== workshop(r).id);
  const initial = metrics(b, plots), updated = metrics(r, plots);
  assert(updated.visibleAxialGapM.median < initial.visibleAxialGapM.median);
  assert(updated.ordinaryVisibleFrontageCoverage > initial.ordinaryVisibleFrontageCoverage);
  assert(updated.ordinaryColliderAreaFraction > initial.ordinaryColliderAreaFraction);
  return { margin: r.margin, baselineGoldenPNGs, staticAccessAndRoadEqual: true, baseline: initial, dense: updated,
    minimumBuildableClearanceM: { visible: round(Math.min(...containment.map(lot => lot.visible))), collider: round(Math.min(...containment.map(lot => lot.collider))) },
    exactSeams: r.seams.length, exactRebuilds: r.lifecycle.cycles.length };
});
console.log(JSON.stringify({ bundleSha256: dense.bundleSha256, results }, null, 2));
