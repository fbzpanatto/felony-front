import { strict as assert } from 'node:assert';
import { buildCorridorReservation } from '../../../src/app/models/corridor-reservation';
import { buildCurvedCorridor, sampleCorridorAt } from '../../../src/app/models/curved-corridor';
const road = buildCurvedCorridor();
const half = road.carriagewayWidth / 2;
const toZ = (station: number) => sampleCorridorAt(road, station, 0)?.z ?? NaN;
const crosswalk = {from:0,to:0.06};
const stopBar = {from:0.0600000000001,to:4.1};
const values = {
  near: [toZ(half + crosswalk.to),toZ(half + stopBar.from)],
  far: [toZ(road.length-(half+stopBar.from)),toZ(road.length-(half+crosswalk.to))]
};
assert(values.near[0] < values.near[1]);
assert.equal(values.far[0],values.far[1]);
assert.throws(()=>buildCorridorReservation({crosswalk,stopBar,frontageMargin:0}),/positive lengths in world coordinates/);
assert.doesNotThrow(()=>buildCorridorReservation({crosswalk,stopBar:{...stopBar, from:stopBar.from+1e-6},frontageMargin:0}));
let checks=0;
for (let part=0;part<=160;part++) {
  const offset=road.reservationHalfWidth*(part-80)/80;
  const zAt=road.stations.map(({station})=>sampleCorridorAt(road,station,offset)!.z);
  assert(zAt.every((z,i)=>i===0||z>zAt[i-1]));
  checks+=zAt.length-1;
}
console.log(JSON.stringify({...values,positiveSampleSteps:checks}));
