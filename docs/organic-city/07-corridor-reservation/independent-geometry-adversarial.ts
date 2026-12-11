import assert from 'node:assert/strict';
import { buildCorridorReservation } from '../../../src/app/models/corridor-reservation';
import { buildCurvedCorridor, corridorCellFaces } from '../../../src/app/models/curved-corridor';
import { laneOffset } from '../../../src/app/models/grid-nav';
import { CROSSWALK, STOP_BAR } from '../../../src/app/services/graphics/signal-lamp-geometry';
type Point = {x:number; z:number};
const area2 = (polygon: readonly Point[]) => {
  const {x,z} = polygon[0];
  return polygon.reduce((sum,a,i) => {
    const b = polygon[(i + 1) % polygon.length];
    return sum + (a.x-x)*(b.z-z) - (a.z-z)*(b.x-x);
  }, 0);
};
const properCross = (a:Point,b:Point,c:Point,d:Point) => {
  const turn = (p:Point,q:Point,r:Point) => (q.x-p.x)*(r.z-p.z) - (q.z-p.z)*(r.x-p.x);
  return turn(a,b,c)*turn(a,b,d) < 0 && turn(c,d,a)*turn(c,d,b) < 0;
};
const road = buildCurvedCorridor();
const input = {crosswalk:CROSSWALK, stopBar:STOP_BAR, frontageMargin:0};
const baseline = buildCorridorReservation(input);
const close = (x:number,y:number) => assert(Math.abs(x-y) < 1e-9, `${x} ≠ ${y}`);
let stopLanes = 0;
let geometryRings = 0;
let seamHits = 0;
const firstRow = road.start.j;
const lastRow = road.end.j;
for (const margin of [0, .125, 2, 37.75, 80, 90]) {
  const candidate = buildCorridorReservation({...input,frontageMargin:margin});
  const allBands = [candidate.carriageway, candidate.rightOfWay,
    ...candidate.sidewalks.map(s=>s.surface),
    ...candidate.mouths.flatMap(m=>[m.junction,m.crosswalk,m.stopBar,m.frontageExclusion])];
  for (const {polygon} of allBands) {
    assert(area2(polygon)>0);
    for (let i=0;i<polygon.length;i++) {
      for (let j=i+2;j<polygon.length;j++) {
        const next=(j+1)%polygon.length;
        if (next===i) continue;
        assert(!properCross(polygon[i],polygon[(i+1)%polygon.length],polygon[j],polygon[next]));
      }
    }
    geometryRings++;
  }
  for (const mouth of candidate.mouths) {
    const towardJunction = -mouth.towardCorridor;
    const stopXs = mouth.stopBar.polygon.map(p=>p.x);
    for (const i of [0,1]) {
      const x=laneOffset([0,towardJunction],i).x;
      assert(x>Math.min(...stopXs)&&x<Math.max(...stopXs));
      const wrong=laneOffset([0,-towardJunction],i).x;
      assert(wrong<Math.min(...stopXs)||wrong>Math.max(...stopXs));
      stopLanes++;
    }
  }
}
for (const seamZ of [1000,1080,1160]) {
  for (const side of baseline.sidewalks){
    const e=side.frontage.outerEdge;
    const k=e.findIndex(p=>p.z>seamZ);
    const a=e[k-1], b=e[k], f=(seamZ-a.z)/(b.z-a.z);
    for (let j=firstRow;j<=lastRow;j++){
      const hits=corridorCellFaces(road,road.start.i,j).flatMap(face=>face.vertices)
        .filter(v=>v.z===seamZ&&v.offset===side.side*road.reservationHalfWidth);
      for (const v of hits){
        close(v.x,a.x+(b.x-a.x)*f);
        close(v.station,a.station+(b.station-a.station)*f);
        seamHits++;
      }
    }
  }
}
const bad = [
  {name:'subnormal positive crosswalk', recipe:{...input, crosswalk:{from:0,to:Number.MIN_VALUE}}},
  {name:'representable station width lost in world coordinates',recipe:{...input, crosswalk:{from:1,to:1+Number.EPSILON}}},
  {name:'neighboring distinct offsets that collapse when applied',recipe:{...input, crosswalk:{from:.1,to:.2}, stopBar:{from:.2+Number.EPSILON,to:4.1}}},
  {name:'minute allowed frontage collapses in world coordinates',recipe:{...input,frontageMargin:(baseline.sidewalks[0].frontage.to-baseline.sidewalks[0].frontage.from)/2-2e-14}},
];
const edgeResults=bad.map(({name,recipe})=>{
  try {
    const p=buildCorridorReservation(recipe);
    return {name,crosswalkAreas:p.mouths.map(m=>area2(m.crosswalk.polygon)/2),
      stationGap:p.mouths.map(m=>Math.max(m.stopBar.from-m.crosswalk.to,m.crosswalk.from-m.stopBar.to)),
      frontageStationSpan:p.sidewalks[0].frontage.to-p.sidewalks[0].frontage.from,
      frontageWorldSpanZ:p.sidewalks[0].frontage.outerEdge.at(-1)!.z-p.sidewalks[0].frontage.outerEdge[0].z};
  } catch(error) { return {name,rejected:String(error)}; }
});
console.log(JSON.stringify({geometryRings,stopLanes,seamHits,edgeResults},null,2));
