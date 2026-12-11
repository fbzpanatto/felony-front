import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { buildCorridorParcelPlan, type CorridorParcelRecipe } from '../../../../src/app/models/corridor-parcels';
import { buildCorridorReservation } from '../../../../src/app/models/corridor-reservation';
import { buildCurvedCorridor, projectCorridorPoint } from '../../../../src/app/models/curved-corridor';
import { CONFIG } from '../../../../src/app/models/constants';
import { CROSSWALK, STOP_BAR } from '../../../../src/app/services/graphics/signal-lamp-geometry';
import { Lot } from '../../../../src/app/services/city/lot';
import { MAX_OVERHANG } from '../../../../src/app/services/city/shophouse';
const road = buildCurvedCorridor();
const marks = { crosswalk: CROSSWALK, stopBar: STOP_BAR, frontageMargin: 0 };
const seed = (n:number)=>n.toString(16).padStart(32,'0');
const hash = createHash('sha256');
const counts={accepted:0,rejected:0,invalid:0,lots:0,scanlines:0,boxPairs:0,latticeChecks:0,walkPoints:0,carPoints:0,positive:0,negative:0};
let smallestCarGap=Infinity;
let smallestOutGap=Infinity;
const sideAtZ=(vertices:ReadonlyArray<{z:number;x:number}>, z:number)=>{
  for (let i=1;i<vertices.length;i++) {
    const a=vertices[i-1], b=vertices[i];
    if(z>=a.z && z<=b.z)return a.x+(b.x-a.x)*(z-a.z)/(b.z-a.z);
  }
  throw Error('Sample outside strip');
};
function assertPlan(recipe: CorridorParcelRecipe) {
 const plan=buildCorridorParcelPlan(recipe);
 assert.deepEqual(plan,buildCorridorParcelPlan(recipe));
 hash.update(JSON.stringify(plan));
 if(plan.status==='rejected'){
   counts.rejected++;
   assert(!('workshop' in plan)&&!('lots' in plan)); return;
 }
 counts.accepted++;
 assert.equal(new Set(plan.lots.map(l=>l.id)).size,plan.lots.length);
 assert.equal(plan.lots.filter(l=>l.use==='workshop').length,1);
 assert.equal(plan.blocks.length,2); assert(plan.lots.length<=16);
 assert(Object.isFrozen(plan.descriptor)&&Object.isFrozen(plan.descriptor.reservation.stopBar));
 for(const [idx,lot] of plan.lots.entries()){
   counts.lots++;
   const strip=plan.blocks.find(b=>b.id===lot.blockId)!;
   const {minX,maxX,minZ,maxZ}=lot.bounds;
   const front=Math.min(lot.side*minX,lot.side*maxX), rear=Math.max(lot.side*minX,lot.side*maxX);
   assert(front<rear && minZ<maxZ);
   const frontCoords=[minZ, ...strip.front.filter(p=>p.z>minZ&&p.z<maxZ).map(p=>p.z),maxZ];
   for(const z of frontCoords){
      const outsideGap=front-lot.side*sideAtZ(strip.front,z);
      assert(outsideGap>0); assert(lot.side*sideAtZ(strip.back,z)>rear);
      smallestOutGap=Math.min(smallestOutGap,outsideGap);
      counts.scanlines++;
   }
   for(const other of plan.lots.slice(idx+1)){
     const b=other.bounds;
     assert(maxX<=b.minX||minX>=b.maxX||maxZ<=b.minZ||minZ>=b.maxZ);
     counts.boxPairs++;
   }
   for(const [x,z] of [[0,0],[39,-99],[-121,87]]){
     let area=0;
     const size=80;
     for(let i=-4;i<=3;i++) for(let j=9;j<=17;j++){
       const ax=x+i*size, az=z+j*size;
       area+=Math.max(0,Math.min(maxX,ax+size)-Math.max(minX,ax))*Math.max(0,Math.min(maxZ,az+size)-Math.max(minZ,az));
     }
     assert(Math.abs(area-(maxX-minX)*(maxZ-minZ))<1e-9);
     counts.latticeChecks++;
   }
 }
 const chosen=plan.lots.find(l=>l.id===plan.workshop.lotId)!;
 counts[chosen.side===1?'positive':'negative']++;
 const reserv=buildCorridorReservation(recipe.reservation);
 const walk=reserv.sidewalks.find(s=>s.side===chosen.side)!.walkCenter;
 const path=plan.workshop.walk;
 const last=path[path.length-1], beforeLast=path[path.length-2], frontage=path.slice(0,-2);
 assert(Math.abs(beforeLast.z-last.z-1.8)<1e-10);
 const {footprint,vehicleAnchor:a}=plan.workshop;
 const lane=road.lanes.find(l=>l.id===a.laneId)!;
 assert.equal(a.direction,chosen.side);
 assert.equal(a.level,0);
 assert.equal(lane.index,1);
 assert.equal(Math.abs(lane.offset),10.35);
 assert.equal(a.y,0);
 const kit=new Lot((chosen.bounds.minX+chosen.bounds.maxX)/2,(chosen.bounds.minZ+chosen.bounds.maxZ)/2,
   chosen.bounds.maxX-chosen.bounds.minX,chosen.bounds.maxZ-chosen.bounds.minZ,chosen.facing,6.4,false,false);
 kit.street=true; kit.streetTop=6.4;
 assert.deepEqual(kit.footprint({x:footprint.x,z:footprint.z,sx:12,sz:16},0.005),footprint);
 for(let h=0;h<=8;h++){
   const z=last.z+(beforeLast.z-last.z)*h/8;
   const walkX=sideAtZ(frontage,z);
   assert(Math.abs(walkX-sideAtZ(walk,z))<1e-10);
   assert(Math.abs(projectCorridorPoint(road,{x:walkX,z})!.offset-chosen.side*road.sidewalk.offset)<1e-8);
   assert(z>chosen.bounds.minZ&&z<chosen.bounds.maxZ);
   for(let k=0;k<=4;k++){
     const x=walkX+(last.x-walkX)*k/4;
     assert(chosen.side*(x-walkX)>=-1e-12);
     assert(chosen.side*x < chosen.side*footprint.x-footprint.sx/2-MAX_OVERHANG);
     assert(!plan.lots.some(l=>l.id!==chosen.id&&x>l.bounds.minX&&x<l.bounds.maxX&&z>l.bounds.minZ&&z<l.bounds.maxZ));
     counts.walkPoints++;
   }
 }
 const {len,wid}=CONFIG.VEHICLES.sedan;
 for(let i=0;i<=6;i++) for(let j=0;j<=4;j++){
   const along=len*(i/6-.5), across=wid*(j/4-.5);
   const p=projectCorridorPoint(road,{x:a.x+along*a.tangent.x+across*a.tangent.z,
     z:a.z+along*a.tangent.z-across*a.tangent.x});
   assert(p&&p.y===0&&p.station>chosen.from&&p.station<chosen.to);
   const gap=lane.width/2-Math.abs(p.offset-lane.offset);
   assert(gap>0); smallestCarGap=Math.min(smallestCarGap,gap); counts.carPoints++;
 }
}
for(let n=0;n<16;n++) for(const frontageMargin of [0,0.025,2,4,8,12,20,35,84])
  for(const blockDepth of [1,15,18,21.5,24]) for(const frontSetback of [3.9,4.2,6.7,24]) {
    assertPlan({seed:seed(n),blockDepth,frontSetback,reservation:{...marks,frontageMargin}});
  }
const base = {seed:seed(11),blockDepth:24,frontSetback:3.9,reservation:{...marks,crosswalk:{...CROSSWALK},stopBar:{...STOP_BAR}}};
const initial=buildCorridorParcelPlan(base), pin=JSON.stringify(initial);
base.reservation.crosswalk.to=3;
base.reservation.stopBar.to=3.9;
base.reservation.frontageMargin=2;
assert.equal(JSON.stringify(initial),pin); assert.notEqual(initial.descriptor.id,buildCorridorParcelPlan(base).descriptor.id);
for(const invalid of [
  {...base, seed:'0'.repeat(31)}, {...base, blockDepth:1e-100}, {...base, blockDepth:Infinity},
  {...base, frontSetback:3.9-1e-8}, {...base, frontSetback:NaN},
  {...base, reservation:{...marks,crosswalk:{from:1,to:1+Number.EPSILON}}},
  {...base, reservation:{...marks,frontageMargin:90.36082736409704}},
]){
 assert.throws(()=>buildCorridorParcelPlan(invalid),RangeError); counts.invalid++;
}
assert(counts.positive>0&&counts.negative>0);
console.log(JSON.stringify({counts,smallestCarGap,smallestOutGap,plansSha256:hash.digest('hex')},null,2));
