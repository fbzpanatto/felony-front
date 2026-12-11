import assert from 'node:assert/strict';
import { CONFIG, VEHICLE_SPECS } from '../../../src/app/models/constants';
import { armsAt, isJunction, stepNode, segX, segZ } from '../../../src/app/models/road-grid';
import { gridServiceAt } from '../../../src/app/models/service-grid';
import { pilotViaduct } from '../../../src/app/models/viaduct';
import { planRegion } from '../../../src/app/models/regional-plan';
import { hash2 } from '../../../src/app/models/utils';
import { busStopSite } from '../../../src/app/services/city/street-kit';
import { superLotAt } from '../../../src/app/services/city/superlot';

const CH = CONFIG.CHUNK;
const hx = 8, hz = 7;
const insideMask = [12, 3];
const viaduct = pilotViaduct();
const masp = { name: 'MASP', axis: 'z', side: 'right' } as const;
const controls = (x: number, z: number) => hash2(x * 991, z * 883) < 0.01 && segX(x, z) && segX(x + 1, z) && segZ(x, z) && segZ(x, z + 1);
const isCivil = (x: number, z: number) => hash2(Math.floor(x / CONFIG.DISTRICT_CHUNKS) * 31 + 7, Math.floor(z / CONFIG.DISTRICT_CHUNKS) * 17 - 3) >= 0.92;
const candidates: unknown[] = [];
for (let radius = 0; radius < 24 && candidates.length < 8; radius++) {
  for (let x = hx - radius; x <= hx + radius; x++) for (let z = hz - radius; z <= hz + radius; z++) {
    if (Math.max(Math.abs(x - hx), Math.abs(z - hz)) !== radius) continue;
    for (let axis = 0; axis <= 1; axis++) {
      const dx = axis === 0 ? 1 : 0, dz = 1 - dx;
      const dest = { i: 0, j: 0 };
      if (!isJunction(x, z) || !stepNode(x, z, dx, dz, dest) || dest.i !== x + dx * 3 || dest.j !== z + dz * 3 || !isJunction(dest.i, dest.j)) continue;
      if ([1, 2].some(k => armsAt(x + dx * k, z + dz * k) !== insideMask[axis])) continue;
      const cells = [0, 1, 2, 3].map(k => [x + dx * k, z + dz * k]);
      if (cells.some(([i, j]) => (i === hx && j === hz) || gridServiceAt(i, j, hx, hz) || busStopSite(i, j) || isCivil(i,j)
        || Boolean(superLotAt(masp, controls, i, j)) || viaduct.corridorRectHit(i * CH, j * CH, 40, 40, 16))) continue;
      candidates.push({ axis, cells, arms: cells.map(([i,j]) => armsAt(i,j)), z: z * CH, x: x * CH, dist: Math.hypot(x - hx, z - hz) * CH });
    }
  }
}
console.log(JSON.stringify({ origin:[hx,hz], candidates }, null, 2));
console.log(JSON.stringify({ sedan: VEHICLE_SPECS.sedan, bus: VEHICLE_SPECS.bus, cruiser: VEHICLE_SPECS.cruiser }));
const x0 = 0, z0 = 960, z1 = 1200, collar = 30, A = 7, L = z1 - z0 - collar * 2;
const samples = 28800;
let minRadius = Infinity, maxHeading = 0, arc = 0, maxLeftExtent = -Infinity, minRightExtent = Infinity, px = x0, pz = z0;
const reservation = 19;
const speedTarget = (radius: number, maxG: number) => Math.sqrt(maxG * 9.81 * radius) * 0.86;
function shape(z: number) {
  const u = (z - z0 - collar) / L;
  if (u <= 0 || u >= 1) return { x: x0, slope: 0, curv: 0 };
  const k = u * (1 - u), dk = 1 - 2 * u;
  const slope = A * 64 * 3 * k ** 2 * dk / L;
  const second = A * 64 * (6 * k * dk ** 2 - 6 * k ** 2) / L ** 2;
  return { x: x0 + A * 64 * k ** 3, slope, curv: second / (1 + slope * slope) ** 1.5 };
}
for (let n = 1; n <= samples; n++) {
  const z = z0 + n * (z1 - z0) / samples;
  const { x, slope, curv } = shape(z);
  minRadius = Math.min(minRadius, 1 / Math.abs(curv));
  maxHeading = Math.max(maxHeading, Math.abs(Math.atan(slope)));
  const nx = 1 / Math.hypot(slope, 1);
  maxLeftExtent = Math.max(maxLeftExtent, x + reservation * nx);
  minRightExtent = Math.min(minRightExtent, x - reservation * nx);
  arc += Math.hypot(x-px,z-pz);
  px = x;
  pz = z;
}
const site = [12,13,14,15].map(j => ({
  i: 0, j, arms: armsAt(0,j), service: gridServiceAt(0,j,hx,hz), stop: !!busStopSite(0,j),
  civil: isCivil(0,j), masp: !!superLotAt(masp, controls, 0,j),
  viaduct: viaduct.corridorRectHit(0,j * CH,40,40,16),
  neighbors: [armsAt(-1,j),armsAt(1,j)],
}));
console.log(JSON.stringify({ site, anchorSeams:[1000,1080,1160].map(z => ({z,...shape(z)})),
  minRadius, laneRadius: minRadius - CONFIG.LANE_OUTER, maxHeadingDeg:maxHeading*180/Math.PI, arc,
  maxLeftExtent, minRightExtent, minimumJacobianToReservation:1 - reservation / minRadius,
  busTarget:speedTarget(minRadius - CONFIG.LANE_OUTER, VEHICLE_SPECS.bus.maxLateralG),
  cruiserTarget:speedTarget(minRadius - CONFIG.LANE_OUTER, VEHICLE_SPECS.cruiser.maxLateralG),
  sedanTarget:speedTarget(minRadius - CONFIG.LANE_OUTER, VEHICLE_SPECS.sedan.maxLateralG),
  legacyFrontageStart: CONFIG.ROAD_W / 2 + 1 }, null, 2));

const roadHalf = CONFIG.ROAD_W / 2;
const bound = { minX: minRightExtent, maxX: maxLeftExtent, minZ: z0 + collar - reservation * Math.sin(maxHeading),
  maxZ: z1 - collar + reservation * Math.sin(maxHeading) };
const overlaps: string[] = [];
function testRect(x0: number, x1: number, z0: number, z1: number, id: string): void {
  if (x0 - roadHalf <= bound.maxX && x1 + roadHalf >= bound.minX
    && z0 - roadHalf <= bound.maxZ && z1 + roadHalf >= bound.minZ) overlaps.push(id);
}
for (let i = -2; i <= 2; i++) for (let j = 10; j <= 16; j++) {
  if (segX(i,j) && (i !== 0 || j < 12 || j > 14)) testRect(i * CH, i * CH, j * CH, (j+1) * CH, 'Z:' + i + ',' + j);
  if (segZ(i,j)) testRect(i * CH, (i+1) * CH, j * CH, j * CH, 'X:' + i + ',' + j);
}
assert.deepEqual(site.map(({arms}) => arms), [15, 3, 3, 15]);
assert(site.every(cell => !cell.service && !cell.stop && !cell.civil && !cell.masp && !cell.viaduct));
assert.deepEqual(overlaps, []);
assert(bound.maxX > roadHalf + 1);
const seed = '1234567890abcdef1234567890abcdef';
const regional = planRegion(seed, {i:-2,j:1});
const approach = regional.edges.find(edge=>edge.id.endsWith(':approach:1'));
assert(approach && regional.water === null);
const regionPortal = regional.portals.find(portal => portal.id === approach.from || portal.id === approach.to);
assert(regionPortal);
console.log(JSON.stringify({ nonChainRoadOverlaps:overlaps, curvedEditBound:bound, coveredCenteredCells:[12,13,14,15],
  regional: { id:regional.id, seed, approach, regionPortal } }, null, 2));
