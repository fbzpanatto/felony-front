import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const [evidence, final = join(evidence, 'captures'), denseReplay, baselineReplay] = process.argv.slice(2);
const raw = folder => JSON.parse(readFileSync(join(folder, 'webgl2.json'), 'utf8'));
const archivedDense = raw(join(evidence, '../density/captures'));
const archivedBaseline = raw(join(evidence, '../density/baseline'));
const refined = raw(final);
const digest = data => createHash('sha256').update(data).digest('hex');

function checkControl(archived, directory) {
  if (!directory) return;
  const fresh = raw(directory);
  assert.equal(fresh.bundleSha256, refined.bundleSha256);
  assert.deepEqual(fresh.assets, archived.assets);
  assert.deepEqual(fresh.recipes, archived.recipes);
}
checkControl(archivedDense, denseReplay);
checkControl(archivedBaseline, baselineReplay);
assert.deepEqual(refined.assets, archivedDense.assets);

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const round = n => Math.round(n * 1000) / 1000;
const degrees = radians => radians * 180 / Math.PI;
const streetFixtures = objects => objects.filter(prop => prop.kind === 'lamp' || prop.kind === 'bench');
const workshop = lots => lots.find(lot => lot.type === 'workshop');
const minimumGap = poses => ({ visual: round(Math.min(...poses.map(p => p.visualGap))),
  body: round(Math.min(...poses.map(p => p.bodyGap))), approaches: poses.filter(p => p.pathClear).length });
const area = p => Math.abs(p.reduce((sum, { x, z }, i) => sum + x * p[(i + 1) % p.length].z - z * p[(i + 1) % p.length].x, 0) / 2);

const variants = refined.recipes.map((r, i) => {
  const d = archivedDense.recipes[i];
  assert.equal(r.margin, d.margin);
  for (const field of ['descriptor', 'workshop', 'envelopes', 'cells', 'padEdges', 'mouths', 'seams']) assert.deepEqual(r[field], d[field]);
  assert.deepEqual(streetFixtures(r.props), streetFixtures(d.props));
  assert.deepEqual(workshop(r.lots), workshop(d.lots));
  for (const [id, rec] of Object.entries(r.screenshots)) assert.equal(digest(readFileSync(join(final, `${id}.png`))), rec.sha256);
  const painted = {};
  let maxSillProjection = 0;
  for (const f of r.finishes) {
    const before = d.lots.find(lot => lot.id === f.id), after = r.lots.find(lot => lot.id === f.id);
    for (const field of ['id', 'type', 'floors', 'parts', 'ownerCells']) assert.deepEqual(after[field], before[field]);
    assert(before.y.every((y, index) => Math.abs(after.y[index] - y) < 1e-6));
    const [a, b, c] = f.collider, [start, end, otherEnd, otherStart] = f.path;
    assert(Math.abs(distance(a, b) - (before.collider.maxX - before.collider.minX)) < 1e-8);
    assert(Math.abs(distance(b, c) - (before.collider.maxZ - before.collider.minZ)) < 1e-8);
    assert(Math.abs(distance(end, otherEnd) - f.pathWidth) < 1e-8 && f.pathWidth === 1.8);
    assert.deepEqual(f.publicLink.slice(1, 3), [start, otherStart]);
    const nearMid = { x: (end.x + otherEnd.x) / 2, z: (end.z + otherEnd.z) / 2 };
    assert(Math.abs(distance(nearMid, f.bay.sill) - 0.05) < 1e-8);
    maxSillProjection = Math.max(maxSillProjection, distance(f.bay.sill, f.bay.facadePoint));
    assert(f.yaw === 0 || f.yaw === f.tangentYaw);
    assert.equal(f.height, 0.23);
    for (const patch of f.patches) {
      const record = painted[patch.key] ?? { pieces: 0, areaM2: 0 };
      painted[patch.key] = { pieces: record.pieces + 1, areaM2: record.areaM2 + area(patch.vertices) };
    }
  }
  for (const m of Object.values(painted)) m.areaM2 = round(m.areaM2);
  const frames = row => Object.fromEntries(Object.entries(row.screenshots).map(([id, { frame }]) => [id,
    { calls: frame.calls, triangles: frame.triangles, geometries: frame.geometries }]));
  const angled = r.finishes.filter(f => f.yaw !== 0);
  return { margin: r.margin, tangent: angled.length, cardinal: r.finishes.length - angled.length,
    maxAngleDegrees: round(Math.max(...angled.map(f => Math.abs(degrees(f.yaw))))),
    cardinalMinimumClearanceM: minimumGap(r.finishes.map(f => f.cardinal)), tangentMinimumClearanceM: minimumGap(r.finishes.map(f => f.tangent)),
    appliedMinimumClearanceM: minimumGap(r.finishes.map(f => f.yaw === 0 ? f.cardinal : f.tangent)),
    maxSillProjectionM: round(maxSillProjection), residential: r.finishes.filter(f => f.program === 'residential').length,
    painted, denseBeds: d.props.length - 12, refinedBeds: r.props.length - 12,
    supportSamples: r.support.length, seams: r.seams.length, exactRebuilds: r.lifecycle.cycles.length,
    dense: frames(d), refined: frames(r) };
});
console.log(JSON.stringify({ bundleSha256: refined.bundleSha256, variants }, null, 2));
