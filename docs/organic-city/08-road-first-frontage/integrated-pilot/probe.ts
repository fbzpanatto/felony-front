import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { CONFIG } from '../../../../src/app/models/constants';
import { buildCompatibilityCorridor, buildCurvedCorridor, corridorCellFaces, projectCorridorPoint,
  sampleCorridorAt, sampleCorridorLane } from '../../../../src/app/models/curved-corridor';
import { resolveOrganicPilot, type OrganicPilotRecipe } from '../../../../src/app/models/organic-pilot';
import { planRegion, sharedRegionPortal } from '../../../../src/app/models/regional-plan';

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const seed = '00000000000000000000000000000000';
const regionalSeed = '1234567890abcdef1234567890abcdef';
const control: OrganicPilotRecipe = {
  version: 'organic-compatibility-pilot-v1', axis: '+z', seed, centerI: 8, centerJ: 7, radius: 8, bow: 7, frontageMargin: 2,
};

function verify(recipe: OrganicPilotRecipe) {
  const result = resolveOrganicPilot(recipe);
  assert.equal(result.status, 'candidate');
  const { road, descriptor, reservation, parcels } = result;
  assert.deepEqual(resolveOrganicPilot(JSON.parse(JSON.stringify(descriptor.recipe))), result);
  const cells = Array.from({ length: road.end.j - road.start.j + 1 }, (_, index) => road.start.j + index);
  const visit = (order: readonly number[]) => Object.fromEntries(order.map(j => [j, hash(corridorCellFaces(road, road.start.i, j))]));
  assert.deepEqual(visit(cells), visit([...cells].reverse()));

  const seamVertices = (j: number, z: number) => [...new Set(corridorCellFaces(road, road.start.i, j)
    .flatMap(face => face.vertices).filter(point => point.z === z).map(point => JSON.stringify(point)))].sort();
  const seams = cells.slice(0, -1).map(j => {
    const z = (j + 0.5) * CONFIG.CHUNK;
    const lower = seamVertices(j, z);
    assert(lower.length > 0);
    assert.deepEqual(lower, seamVertices(j + 1, z));
    return hash(lower);
  });

  const anchor = parcels.workshop.vehicleAnchor;
  const vehicle = sampleCorridorLane(road, anchor.laneId, anchor.station);
  assert(vehicle);
  assert.deepEqual({ x: vehicle.x, z: vehicle.z, tangent: vehicle.tangent }, { x: anchor.x, z: anchor.z, tangent: anchor.tangent });
  const projection = projectCorridorPoint(road, vehicle);
  assert(projection && Math.abs(projection.station - vehicle.station) < 1e-7);
  assert(Object.isFrozen(descriptor.socket.start) && Object.isFrozen(descriptor.reservation.stopBar));
  assert(Object.isFrozen(parcels.workshop.vehicleAnchor));

  return {
    seed: recipe.seed, bow: recipe.bow, frontageMargin: recipe.frontageMargin, status: result.status,
    descriptorHash: hash(descriptor), socket: descriptor.socket, regionIds: descriptor.regionIds, length: road.length,
    roadHash: hash(road), reservationHash: hash(reservation), parcelHash: hash(parcels), seamHashes: seams,
    mouths: reservation.mouths.map(mouth => ({ id: mouth.id, junctionId: mouth.junctionId, incomingLaneIds: mouth.incomingLaneIds,
      outgoingLaneIds: mouth.outgoingLaneIds, crosswalk: [mouth.crosswalk.from, mouth.crosswalk.to], stopBar: [mouth.stopBar.from, mouth.stopBar.to] })),
    laneIds: road.lanes.map(lane => lane.id), requiredRoleId: parcels.workshop.id, screenedCells: result.screenedCells,
    rejected: result.rejected, candidateCount: result.candidateCount, pending: result.pending,
  };
}

const first = verify(control);
const otherSeed = verify({ ...control, seed: regionalSeed });
const structural = verify({ ...control, bow: -5, frontageMargin: 4 });
const negative = verify({ ...control, centerI: -8, centerJ: -8, radius: 16, bow: -7 });
assert.deepEqual(first.laneIds, structural.laneIds);
assert.equal(first.requiredRoleId, structural.requiredRoleId);
assert.notEqual(first.parcelHash, structural.parcelHash);
assert.notEqual(first.descriptorHash, structural.descriptorHash);
assert(first.rejected['regional-destination'] > 0 && otherSeed.rejected.water > 0);
assert(negative.socket.start.i < 0 && negative.socket.end.j < 0);

const oldRoad = buildCurvedCorridor();
assert.equal(oldRoad.length, first.length);
const region = planRegion(regionalSeed, { i: -2, j: 1 });
const approach = region.edges.find(edge => edge.id === 'region-plan-v1:-2:1:approach:1');
const portal = sharedRegionPortal(regionalSeed, { i: -2, j: 1 }, { i: -1, j: 1 });
const unsupported = resolveOrganicPilot({ ...control, axis: '+x' });
const malformed = resolveOrganicPilot({ ...control, bow: 0 });
const noSite = resolveOrganicPilot({ ...control, centerI: 0, centerJ: 0, radius: 0 });
assert(approach && portal && approach.from === portal.id);
assert.deepEqual({ x: portal.x, z: portal.z }, { x: -680, z: 966 });
assert.deepEqual([unsupported.status, malformed.status, noSite.status], ['unsupported', 'malformed', 'no-site']);

const translated = buildCompatibilityCorridor('translated-curb-review', { i: 50, j: -144 }, -7);
const curb = translated.carriagewayWidth / 2;
const translatedCurbs = [0, translated.length].flatMap(station => [-1, 1].map(side => {
  const point = sampleCorridorAt(translated, station, side * curb)!;
  const projected = projectCorridorPoint(translated, point);
  assert.deepEqual(projected, point);
  return { station, x: point.x, z: point.z, offset: point.offset, supportY: point.y };
}));

console.log(JSON.stringify({ first, otherSeed, structural, negative, oldRoadHash: hash(oldRoad), approach, portal,
  unsupported, malformed, noSite, translatedCurbs }, null, 2));
