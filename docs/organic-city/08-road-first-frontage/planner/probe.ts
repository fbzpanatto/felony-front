import assert from 'node:assert/strict';
import { Box3, Matrix4, Vector3 } from 'three';
import { CONFIG } from '../../../../src/app/models/constants';
import { buildCorridorParcelPlan } from '../../../../src/app/models/corridor-parcels';
import { buildCurvedCorridor, projectCorridorPoint } from '../../../../src/app/models/curved-corridor';
import { Lot } from '../../../../src/app/services/city/lot';
import { buildUnit, type ShopSink } from '../../../../src/app/services/city/shophouse';
import { CROSSWALK, STOP_BAR } from '../../../../src/app/services/graphics/signal-lamp-geometry';

const road = buildCurvedCorridor();
const seed = '0'.repeat(32);
const recipe = { seed, blockDepth: 24, frontSetback: Lot.WALK,
  reservation: { crosswalk: CROSSWALK, stopBar: STOP_BAR, frontageMargin: 0 } };

function witness(frontageMargin: number, blockDepth: number) {
  const plan = buildCorridorParcelPlan({ ...recipe, blockDepth, reservation: { ...recipe.reservation, frontageMargin } });
  assert.equal(plan.status, 'planned');
  const { workshop } = plan;
  const lot = plan.lots.find(item => item.id === workshop.lotId)!;
  const { minX, maxX, minZ, maxZ } = lot.bounds;
  const building = new Lot((minX + maxX) / 2, (minZ + maxZ) / 2, maxX - minX, maxZ - minZ, lot.facing, 6.4, false, false);
  building.street = true;
  building.streetTop = 6.4;
  const buildable = building.buildable();
  assert(lot.buildable);
  assert(Math.abs(buildable.x - (lot.buildable.minX + lot.buildable.maxX) / 2) < 1e-12);
  assert(Math.abs(buildable.z - (lot.buildable.minZ + lot.buildable.maxZ) / 2) < 1e-12);
  const { x, z } = workshop.footprint;
  const footprint = building.footprint({ x, z, sx: 12, sz: 16 }, 0.005);
  assert.deepEqual(footprint, workshop.footprint);

  const bounds = new Box3(), part = new Box3();
  let parts = 0, shutters = 0;
  const sink: ShopSink = {
    proceduralOnly: true,
    box(_key, x, y, z, sx, sy, sz) {
      bounds.union(part.setFromCenterAndSize(new Vector3(x, y, z), new Vector3(sx, sy, sz)));
      parts++;
    },
    geo(key, geometry, x, y, z, sx, sy, sz, ry) {
      assert(geometry.index && geometry.getAttribute('position') && geometry.getAttribute('normal') && geometry.getAttribute('uv'));
      geometry.computeBoundingBox();
      assert(geometry.boundingBox);
      const matrix = new Matrix4().makeTranslation(x, y, z)
        .multiply(new Matrix4().makeRotationY(ry)).multiply(new Matrix4().makeScale(sx, sy, sz));
      bounds.union(part.copy(geometry.boundingBox).applyMatrix4(matrix));
      if (key === 'shopShutter') {
        assert(lot.side * (x - footprint.x) < 0);
        shutters++;
      }
      parts++;
    },
  };
  buildUnit(sink, { type: 'workshop', zone: 'industrial', rect: footprint, floors: 1 }, false, -lot.side, 83, true, true, true);
  assert.equal(shutters, 2);
  const lotClearance = Math.min(bounds.min.x - minX, maxX - bounds.max.x, bounds.min.z - minZ, maxZ - bounds.max.z);
  const workshopFront = lot.side === 1 ? bounds.min.x : -bounds.max.x;
  const walkGap = workshopFront - Math.max(...workshop.walk.map(point => lot.side * point.x));
  assert(lotClearance > 0 && walkGap > 0);
  const approach = workshop.vehicleAnchor;
  const lane = road.lanes.find(item => item.id === approach.laneId)!;
  const { len, wid } = CONFIG.VEHICLES.sedan;
  const projected = [-len / 2, len / 2].flatMap(along => [-wid / 2, wid / 2].map(across => {
    const { x, z } = approach.tangent;
    const point = projectCorridorPoint(road, { x: approach.x + along * x + across * z, z: approach.z + along * z - across * x });
    assert(point && point.station > lot.from && point.station < lot.to && point.y === 0);
    return lane.width / 2 - Math.abs(point.offset - lane.offset);
  }));
  const cornerClearance = Math.min(...projected);
  assert(cornerClearance >= approach.sedanClearance);
  return { descriptor: plan.descriptor, lots: plan.lots.length, role: workshop.id, lot: lot.id, side: lot.side,
    direction: approach.direction, parts, shutters, lotClearance, walkGap, cornerClearance, conservativeLaneClearance: approach.sedanClearance };
}

const standard = [witness(0, 24), witness(2, 24), witness(0, 21.5), witness(2, 21.5)];
assert.deepEqual(standard.map(result => result.side), [1, 1, -1, -1]);
assert.equal(new Set(standard.map(result => result.role)).size, 1);
assert.equal(new Set(standard.map(result => result.descriptor.id)).size, standard.length);
const alternative = buildCorridorParcelPlan({ ...recipe, seed: '0'.repeat(31) + '4' });
assert.equal(alternative.status, 'planned');
assert.notEqual(alternative.workshop.lotId, standard[0].lot);
assert.equal(alternative.workshop.id, standard[0].role);
const rejected = buildCorridorParcelPlan({ ...recipe, reservation: { ...recipe.reservation, frontageMargin: 84 } });
assert.equal(rejected.status, 'rejected');
console.log(JSON.stringify({ standard, alternateSeedLot: alternative.workshop.lotId, rejected }, null, 2));
