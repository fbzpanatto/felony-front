import assert from 'node:assert/strict';
import { buildCompatibilityCorridor, sampleCorridorAt, projectCorridorPoint, corridorCellFaces } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/curved-corridor';
import { resolveOrganicPilot, type OrganicPilotRecipe } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-pilot';
let heightFailures = 0, projectionFailures = 0, firstHeightFailure: unknown, firstProjectionFailure: unknown;
let maxStationError = 0, maxOffsetError = 0, samples = 0, candidateCount = 0, noSites = 0;
for (const i of [-144, -9, 0, 50, 144]) for (const j of [-144, -6, 12, 144]) for (const bow of [-7, -1, 1, 7]) {
  const road = buildCompatibilityCorridor('review', {i,j}, bow);
  for (let k = 0; k <= 400; k++) for (const offset of [-19, -13.8, -10.35, 0, 10.35, 13.8, 19]) {
    const at = sampleCorridorAt(road, road.length*(k/400), offset);
    assert(at, JSON.stringify({i,j,bow,k,offset}));
    const projection = projectCorridorPoint(road, at);
    if (!projection) { projectionFailures++; firstProjectionFailure ??= {i,j,bow,k,offset,at}; continue; }
    if (projection.y !== at.y) { heightFailures++; firstHeightFailure ??= {i,j,bow,k,offset,at,projection}; }
    maxStationError = Math.max(maxStationError, Math.abs(projection.station - at.station));
    maxOffsetError = Math.max(maxOffsetError, Math.abs(projection.offset - at.offset));
    samples++;
  }
  for (let row=j; row < j+3; row++) {
    const commonZ = (row + 0.5) * 80;
    function seam(r: number) {
      return [...new Set(corridorCellFaces(road,i,r).flatMap(f=>f.vertices)
        .filter(v=>v.z === commonZ).map(v=>JSON.stringify(v)))].sort();
    }
    assert(seam(row).length);
    assert.deepEqual(seam(row), seam(row+1));
  }
}
function frozen(value: unknown): boolean {
  return value === null || typeof value !== 'object' || Object.isFrozen(value) && Object.values(value).every(frozen);
}
const base: OrganicPilotRecipe = {version:'organic-compatibility-pilot-v1',axis:'+z',seed:'0'.repeat(32),centerI:8,centerJ:7,radius:8,bow:7,frontageMargin:2};
for (let k=0; k<24; k++) for (const [centerI,centerJ] of [[8,7],[-8,-8],[128,-128],[-128,128]]) {
  const result = resolveOrganicPilot({...base,centerI,centerJ,radius:16,seed:k.toString(16).padStart(32,'0'),bow:k%2? -7:7,frontageMargin:k%7});
  assert(frozen(result));
  if (result.status==='candidate') {
    assert(result.pending.startsWith('preserve-or-reject'));
    assert.deepEqual(result,resolveOrganicPilot(JSON.parse(JSON.stringify(result.descriptor.recipe))));
    assert.equal(result.road.id, result.reservation.descriptor.roadId);
    assert.equal(result.reservation.descriptor.id, result.parcels.descriptor.reservation.id);
    candidateCount++;
  } else {
    assert.equal(result.status,'no-site');
    noSites++;
  }
}
const a = resolveOrganicPilot(base), b = resolveOrganicPilot({...base,bow:6});
assert(a.status === 'candidate' && b.status === 'candidate');
assert.notEqual(a.descriptor.id,b.descriptor.id);
assert.notDeepEqual(a.reservation.rightOfWay,b.reservation.rightOfWay);
assert.equal(a.road.id,b.road.id);
assert.equal(a.parcels.workshop.id,b.parcels.workshop.id);
console.log(JSON.stringify({samples,maxStationError,maxOffsetError,candidateCount,noSites,heightFailures,projectionFailures,firstHeightFailure,firstProjectionFailure,bowOnly:{sameScopedReservationId:a.reservation.descriptor.id===b.reservation.descriptor.id,sameScopedParcelKey:a.parcels.descriptor.id===b.parcels.descriptor.id}}));
