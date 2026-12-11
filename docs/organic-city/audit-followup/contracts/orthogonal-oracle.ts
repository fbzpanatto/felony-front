import '@angular/compiler';
import assert from 'node:assert/strict';
import { DIRS, laneOffset } from '../../../../src/app/models/grid-nav';
import { armsAt, segX, segZ } from '../../../../src/app/models/road-grid';
import { Vehicle } from '../../../../src/app/models/vehicle';
import { collectMinimapRuns } from '../../../../src/app/services/game/hud';
import { wrongWayInCells } from '../../../../src/app/services/game/wrong-way';
import { edgeTo, resetEdgeCache } from '../../../../src/app/services/police/route-field';
import { spawnOnArm } from '../../../../src/app/services/traffic/arm-nav';
import { IntersectionArbiter } from '../../../../src/app/services/traffic/intersection';
import { crossSpeedForOptimized, Pedestrian, sidewalkTarget, pedOffStreet } from '../../../../src/app/services/traffic/ped-fsm';

const masks = [
  [15, 11, 7, 15, 13, 13, 15], [14, 15, 14, 11, 7, 15, 15],
  [13, 11, 0, 3, 3, 3, 7], [15, 15, 13, 15, 15, 14, 15],
  [3, 3, 7, 15, 11, 0, 7], [11, 7, 14, 15, 14, 13, 11],
  [15, 14, 13, 15, 13, 14, 15],
];
for (const step of [1, -1]) {
  for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
    const x = i * step, z = j * step;
    assert.equal(armsAt(x, z), masks[z + 3][x + 3], 'junction arms at ' + [x, z]);
  }
}

let hash = 2166136261;
for (let i = -64; i <= 63; i++) for (let j = -64; j <= 63; j++) {
  const bits = Number(segX(i, j)) | (Number(segZ(i, j)) << 1);
  hash = Math.imul(hash ^ bits, 16777619) >>> 0;
}
assert.equal(hash.toString(16), '52788329', 'legacy road-cells golden');

const segments: number[] = [];
const length = collectMinimapRuns(-2, 2, -2, 2, segments);
assert.deepEqual(segments.slice(0, length), [
  0,-2,-2,0, 0,-2,1,2, 0,0,-2,2, 0,1,-1,1, 0,2,-2,2,
  1,-2,-2,2, 1,-1,0,2, 1,0,-2,2, 1,1,-2,2, 1,2,-2,0,
], 'minimap runs, including gap on row -2');

const target = { i: 0, j: 0 };
resetEdgeCache();
for (let warm = 0; warm < 2; warm++) {
  assert.equal(edgeTo(0, 0, 3, target), 160, 'south corridor from origin');
  assert.deepEqual(target, { i: 0, j: -2 });
  assert.equal(edgeTo(-1, 0, 3, target), -1, 'absent south arm at T');
}
assert.equal(spawnOnArm(-1, 0, [0, -1], 24), false);
assert.equal(spawnOnArm(-1, 0, [0, 1], 24), true);
assert.equal(spawnOnArm(0, 0, [1, 0], 6), false);

assert.equal(laneOffset(DIRS[0], 0).z, -3.45);
assert.equal(laneOffset(DIRS[0], 1).z, -10.35);
assert.equal(laneOffset([1, 0], 0).z, -3.45);
assert.equal(laneOffset([1, 0], 1).z, -10.35);
assert.equal(wrongWayInCells(36, -3.45, 12, 0), false);
assert.equal(wrongWayInCells(36, 3.45, 12, 0), true);
assert.equal(wrongWayInCells(2, 3.45, 12, 0), false);
assert.equal(wrongWayInCells(36, 3.45, 2, 0), false);

const box = new IntersectionArbiter();
const east = new Vehicle('traffic', 'sedan', 0);
const north = new Vehicle('traffic', 'sedan', 0);
east.dir = [1, 0];
north.dir = [0, 1];
assert.equal(box.claim('cross', east, east.dir, 0, 0, true), true);
assert.equal(box.claim('cross', north, north.dir, 0.1, 10), false);
assert.equal(box.isQueued('cross', north.id), true);
box.release(east);
assert.equal(box.claim('cross', north, north.dir, 0.2, 10), true);

const pedestrian: Pedestrian = {
  x: 16.6, z: 40, dx: 0, dz: 1, axis: 'v', side: 1, speed: 1.4,
  panic: 0, phase: 0, state: 'walk', hitSpeed: 0, crossAxis: 'x',
  crossFrom: 16.6, crossTo: 6.6, crossSpeed: 0, crossLine: 0,
  crossBack: false, detour: 0, tries: 0, stuckT: 0, crossBest: Infinity,
  intent: 'ahead', waitT: 0, stagger: 0, stopId: '', busT: 0, busCd: 0,
  viaS: -1, viaDir: 1, y: 0, seat: null, sitStage: 0, sitT: 0, sitFor: 0,
};
assert.equal(sidewalkTarget(pedestrian), 16.6);
assert.equal(pedOffStreet(pedestrian), false);
pedestrian.x = -63.4;
pedestrian.z = -40;
assert.equal(pedOffStreet(pedestrian), true);
pedestrian.x = 16.6;
pedestrian.z = 0;
const lights = {
  nearestIntersection: () => ({ ix: 0, iz: 0 }),
  lightTiming: () => ({ ns: 'red', ew: 'green', nsLeft: 10, ewLeft: 10 }),
};
assert.equal(crossSpeedForOptimized(pedestrian, lights, 0, 10, false), 1.4);
assert.equal(crossSpeedForOptimized(pedestrian, lights, 0, 0.1, false), 0);
assert.equal(crossSpeedForOptimized(pedestrian, lights, 0, 10, true), 0);
console.log('PASS: orthogonal road, minimap, police, spawn, lane, queue and pedestrian observations');
