import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { CONFIG } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/constants';
import { DEFAULT_ORGANIC_DISTRICT_RECIPE, planOrganicDistrict, type OrganicDistrictPlan } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-district';
import { planOrganicDistrictParcels, sliceOrganicDistrictParcels, DEFAULT_ORGANIC_DISTRICT_PARCEL_RECIPE, type OrganicDistrictParcelPlan } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-district-parcels';
import { materializeOrganicDistrictNative, measureOrganicDistrictNative } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/city/organic-district-native';
import { boundsOf,signature } from './native';
import { area,cellBox,containsBox,containsPoint,deepFrozen,districtCell,intersection,near,onSegment,overlaps,polygonArea,polygonInside,requiredCells,samplesAlong,type Point } from './geometry';

type Parcel=OrganicDistrictParcelPlan['parcels'][number];
const BASE=DEFAULT_ORGANIC_DISTRICT_RECIPE;
const ALTERNATE='0123456789abcdef0123456789abcdef';
const MAX_EPS=1e-6;
const configs=[
  {name:'base',input:BASE},
  {name:'signed',input:{...BASE,seed:ALTERNATE,region:{i:-2,j:1}}},
  {name:'structural',input:{...BASE,width:274,depth:200}},
  {name:'setback',input:BASE},
  {name:'boundary',input:{...BASE,seed:ALTERNATE,region:{i:-128,j:128}}},
  {name:'reverse-link',input:{...BASE,seed:ALTERNATE,width:274,depth:200,region:{i:0,j:-1}}},
];
const digest=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function assertPath(from:string,to:string,links:readonly [string,string][]) {
  const found=new Set([from]),queue=[from];
  for(const current of queue) for(const [a,b] of links) if(a===current&&!found.has(b)) {found.add(b);queue.push(b);}
  assert(found.has(to), `No path ${from.split('/').at(-1)} to ${to.split('/').at(-1)}`);
}

function verifyVehicle(district:OrganicDistrictPlan,plan:OrganicDistrictParcelPlan,parcel:Parcel) {
  const arrival=parcel.vehicleArrival;
  assert(arrival);
  assert.equal(arrival.vehicle,'sedan');
  const style=CONFIG.VEHICLES[arrival.vehicle];
  const halfLength=style.len/2,halfWidth=style.wid/2+0.15;
  const minimum=style.len*CONFIG.WHEELBASE_RATIO/Math.tan(style.steerMax);
  assert(arrival.turn.radius>=minimum);
  const lane=district.lanes.find(item=>item.id===arrival.laneId);
  assert(lane);
  const road=district.roads.find(item=>item.id===lane.roadId);
  assert(road);
  assert.equal(road.profileId,'local-two-way-v1');
  const drive=district.reservations.find(r=>r.kind==='road'&&r.sourceId===road.id);
  const sidewalk=district.reservations.find(r=>r.id===arrival.sidewalk.reservationId);
  assert(drive && sidewalk);
  assert.equal(sidewalk.kind,'sidewalk');
  assert.equal(arrival.sidewalk.priority,'pedestrian');
  assert(containsBox(sidewalk.bounds,arrival.sidewalk.bounds));
  assert(onSegment(lane.from,lane.to,arrival.turn.start));
  assert(containsBox(parcel.support.bounds,arrival.arrivalBounds));
  assert.equal(arrival.turn.start.y,0);
  assert.equal(arrival.turn.end.y,road.sidewalk.elevation);
  assert.equal(arrival.center.y,parcel.support.y);
  const reserved=district.reservations.filter(item=>item.id!==drive.id && item.id!==sidewalk.id);
  for(const sweep of [...arrival.sweptBounds,arrival.sidewalk.bounds]) assert(reserved.every(item=>!overlaps(item.bounds,sweep)), 'Published sedan corridor intersects protected reservation');

  const { turn }=arrival;
  const angle=Math.atan2(turn.start.z-turn.center.z,turn.start.x-turn.center.x);
  assert(near(turn.end,{x:turn.center.x+turn.radius*Math.cos(angle+turn.sweep),z:turn.center.z+turn.radius*Math.sin(angle+turn.sweep)}));
  const sign=Math.sign(turn.sweep);
  assert(near({x:-sign*Math.sin(angle),z:sign*Math.cos(angle)},lane.fromTangent));
  const cases:Array<[Point,number]>=[];
  for(let i=0;i<=256;i++) {
    const theta=angle+turn.sweep*i/256;
    cases.push([{x:turn.center.x+turn.radius*Math.cos(theta),z:turn.center.z+turn.radius*Math.sin(theta)},theta+sign*Math.PI/2]);
  }
  for(const p of samplesAlong(turn.end,arrival.center)) cases.push([p,angle+turn.sweep+sign*Math.PI/2]);
  const otherColliders=plan.parcels.flatMap(p=>p.placement.colliders);
  for(const [center,heading] of cases) {
    const dx=Math.cos(heading),dz=Math.sin(heading);
    const corners=[[-halfLength,-halfWidth],[halfLength,-halfWidth],[halfLength,halfWidth],[-halfLength,halfWidth]].map(([along,side])=>({x:center.x+dx*along-dz*side,z:center.z+dz*along+dx*side}));
    assert(corners.every(p=>arrival.sweptBounds.some(bounds=>containsPoint(bounds,p))), 'Unreserved sedan corner');
    const supportArea=polygonInside(corners,drive.bounds)+polygonInside(corners,sidewalk.bounds)+polygonInside(corners,parcel.support.bounds);
    assert(Math.abs(polygonArea(corners)-supportArea)<MAX_EPS,'Sedan overhang lacks support');
    assert(Math.abs(polygonInside(corners,sidewalk.bounds)-polygonInside(corners,arrival.sidewalk.bounds))<MAX_EPS,'Unmarked sidewalk conflict');
    assert(otherColliders.every(bounds=>polygonInside(corners,bounds)<MAX_EPS),'Sedan touches collider');
  }
  return cases.length;
}

function verifyParcel(district:OrganicDistrictPlan, plan:OrganicDistrictParcelPlan, parcel:Parcel) {
  const block=plan.blocks.find(b=>b.id===parcel.blockId);
  assert(block && containsBox(block.bounds,parcel.support.bounds));
  assert(containsBox(parcel.support.bounds,parcel.placement.visualBounds));
  assert(parcel.placement.colliders.every(box=>containsBox(parcel.support.bounds,box)));
  const protectedSpace=district.reservations;
  assert(protectedSpace.every(item=>!overlaps(item.bounds,parcel.support.bounds)));
  assert(protectedSpace.every(item=>!overlaps(item.bounds,parcel.placement.visualBounds)));
  assert(plan.parcels.filter(p=>p.id!==parcel.id).every(other=>!overlaps(other.support.bounds,parcel.support.bounds)));
  const native=materializeOrganicDistrictNative(parcel.use,parcel.placement.seed,parcel.placement.pose);
  assert(native);
  assert.equal(native.recipeId,parcel.placement.recipeId);
  const observed=boundsOf(native.parts);
  assert(containsBox(parcel.placement.visualBounds,observed.bounds));
  for(const [edge, value] of Object.entries(native.bounds)) assert(Math.abs(parcel.placement.visualBounds[edge as keyof typeof native.bounds]-value)<MAX_EPS);
  assert.equal(native.colliders.length,parcel.placement.colliders.length);
  for(const [i,box] of native.colliders.entries()) for(const [edge,value] of Object.entries(box)) assert(Math.abs(parcel.placement.colliders[i][edge as keyof typeof box]-value)<MAX_EPS);
  assert.equal(observed.bounds.minY>=parcel.support.y-0.021,true,'Geometry is ungrounded');
  assert.equal(observed.bounds.minY<=parcel.support.y+MAX_EPS,true,'Geometry floats above ground');
  assert.equal(parcel.placement.pose.y,parcel.support.y);
  assert.deepEqual(parcel.placement.owner,districtCell(parcel.placement.pose));
  const allColliders=plan.parcels.flatMap(p=>p.placement.colliders);
  for(const seat of native.seats) {
    assert.equal(seat.approach.y,parcel.support.y);
    assert(containsPoint(parcel.support.bounds,seat.approach));
    assert(allColliders.every(bounds=>!containsPoint(bounds,seat.approach)));
  }
  let walkSamples=0;
  if(parcel.walk) {
    const walk=parcel.walk;
    const attached=district.walkLinks.find(l=>l.id===walk.publicLinkId);
    assert(attached);
    const [a,b]=walk.points;
    assert(onSegment(attached.points[0],attached.points.at(-1)!,a));
    assert(native.entry&&near(native.entry,b));
    assert.equal(a.y,b.y);
    const allowedSidewalk=protectedSpace.find(reservation=>reservation.kind==='sidewalk'&&containsPoint(reservation.bounds,a));
    assert(allowedSidewalk);
    assert(protectedSpace.filter(reservation=>reservation.id!==allowedSidewalk.id).every(item=>!overlaps(item.bounds,walk.bounds)));
    assert(allColliders.every(bounds=>!overlaps(bounds,walk.bounds)));
    const vehicleBoxes=plan.parcels.flatMap(other=>other.vehicleArrival?.sweptBounds??[]);
    assert(vehicleBoxes.every(bounds=>!overlaps(bounds,walk.bounds)),'Pedestrian access crosses vehicle swept section');
    for(const p of samplesAlong(a,b)) {
      assert(containsPoint(allowedSidewalk.bounds,p)||containsPoint(parcel.support.bounds,p),'Walk approach gap');
      walkSamples++;
    }
  }
  return {vertices:observed.vertices,walkSamples,signature:signature(native.parts)};
}

function verifySlices(plan:OrganicDistrictParcelPlan) {
  const byCell=(a:{i:number;j:number})=>a.i+'/'+a.j;
  const cells=plan.cells.map(cell=>sliceOrganicDistrictParcels(plan,cell));
  const shuffled=[...plan.cells].sort((a,b)=>((a.i*73856093)^(a.j*19349663))-((b.i*73856093)^(b.j*19349663)));
  for(const cell of shuffled) assert.deepEqual(sliceOrganicDistrictParcels(plan,cell),cells.find(candidate=>byCell(candidate.cell)===byCell(cell)));
  let references=0,fragments=0;
  for(const parcel of plan.parcels) {
    const sections=[parcel.support.bounds,...(parcel.walk?[parcel.walk.bounds]:[]),
      ...(parcel.vehicleArrival?[parcel.vehicleArrival.sidewalk.bounds,...parcel.vehicleArrival.sweptBounds]:[])];
    const expected=[...new Set(sections.flatMap(box=>requiredCells(box).map(byCell)))].sort();
    const actual=cells.flatMap(item=>item.references.filter(ref=>ref.id===parcel.placement.id).map(ref=>({cell:byCell(item.cell),owned:ref.owned})));
    assert.deepEqual(actual.map(ref=>ref.cell).sort(),expected);
    assert.deepEqual(actual.filter(ref=>ref.owned).map(ref=>ref.cell),[byCell(parcel.placement.owner)]);
    let combined=0;
    for(const cell of cells) {
      const want=intersection(parcel.support.bounds,cellBox(cell.cell));
      const got=cell.supports.find(support=>support.id===parcel.support.id);
      assert.deepEqual(got?.bounds,want);
      if(got) { assert.equal(got.y,parcel.support.y);combined+=area(got.bounds);fragments++; }
    }
    assert(Math.abs(combined-area(parcel.support.bounds))<MAX_EPS);
    references+=actual.length;
  }
  let curbCuts=0;
  for(const parcel of plan.parcels) {
    const curb=parcel.vehicleArrival?.sidewalk;
    if(!curb) continue;
    let combined=0;
    for(const cell of cells) {
      const want=intersection(curb.bounds,cellBox(cell.cell));
      const got=cell.curbCuts.find(cut=>cut.id===parcel.id+'/curb-cut');
      assert.deepEqual(got?.bounds,want);
      if(got) {
        assert.equal(got.reservationId,curb.reservationId);
        assert.equal(got.priority,'pedestrian');
        assert.equal(got.curbY,0);
        assert.equal(got.walkY,parcel.support.y);
        combined+=area(got.bounds);curbCuts++;
      }
    }
    assert(Math.abs(combined-area(curb.bounds))<MAX_EPS);
  }
  return {references,fragments,curbCuts};
}

function verifyFacilities(district:OrganicDistrictPlan, plan:OrganicDistrictParcelPlan) {
  assert.deepEqual(plan.facilities.map(facility=>facility.role).sort(),['bank','home','police','workshop']);
  const recovery=district.anchors.find(item=>item.role==='recovery');
  assert.deepEqual(plan.recovery,recovery);
  const laneGraph=district.junctions.flatMap(junction=>junction.movements.map(move=>[move.fromLaneId,move.toLaneId] as [string,string]));
  const pedestrianGraph=district.walkLinks.flatMap(link=>[[link.from,link.to],[link.to,link.from]] as [string,string][]);
  for(const facility of plan.facilities) {
    const requested=district.anchors.find(item=>facility.requestedAnchorId===item.id);
    const parcel=plan.parcels.find(item=>facility.parcelId===item.id);
    assert(requested && parcel && parcel.walk);
    assert.equal(facility.regionalIntentId,requested.regionalIntentId);
    assert.equal(parcel.use,facility.role);
    assert.equal(facility.destinationId,parcel.placement.id);
    assert.deepEqual(facility.walk,parcel.walk);
    const lane=district.lanes.find(item=>item.id===facility.laneId);
    assert(lane&&onSegment(lane.from,lane.to,facility.laneAccess));
    assertPath(recovery!.laneId,facility.laneId,laneGraph);
    assertPath(facility.laneId,recovery!.laneId,laneGraph);
    const link=district.walkLinks.find(item=>item.id===facility.walk.publicLinkId);
    assert(link);
    assertPath(requested.walkNodeId,link.from,pedestrianGraph);
    if(facility.role==='workshop') assert.equal(facility.vehicleArrival?.laneId,facility.laneId);
  }
}

const outcomes=[];
for(const {name,input} of configs) {
  const district=planOrganicDistrict(input);
  assert(district.status==='planned',name);
  const recipe=name==='setback'?{...DEFAULT_ORGANIC_DISTRICT_PARCEL_RECIPE,parcelDepth:32,frontSetback:3}:DEFAULT_ORGANIC_DISTRICT_PARCEL_RECIPE;
  const plan=planOrganicDistrictParcels(district,measureOrganicDistrictNative,recipe);
  assert(plan.status==='planned',JSON.stringify({name,status:plan.status,why:plan.status==='no-fit'?plan.reason:null}));
  deepFrozen(plan);
  verifyFacilities(district,plan);
  assert.equal(plan.descriptor.nativeInputs.length,9);
  for(const parcel of plan.parcels) assert.deepEqual(plan.descriptor.nativeInputs.find(record=>record.use===parcel.use),
    {use:parcel.use,seed:parcel.placement.seed,recipeId:parcel.placement.recipeId});
  const counts=plan.parcels.map(parcel=>verifyParcel(district,plan,parcel));
  const vehicle=verifyVehicle(district,plan,plan.parcels.find(parcel=>parcel.use==='workshop')!);
  const slices=verifySlices(plan);
  const regen=planOrganicDistrictParcels(district,measureOrganicDistrictNative,recipe);
  assert.deepEqual(regen,plan);
  const reversed=[...plan.parcels].reverse().map(parcel=>signature(materializeOrganicDistrictNative(parcel.use,parcel.placement.seed,parcel.placement.pose)!.parts)).reverse();
  assert.deepEqual(reversed,counts.map(record=>record.signature));
  outcomes.push({name,seed:input.seed,direction:district.descriptor.linkDirection,uses:plan.parcels.map(parcel=>parcel.use),omitted:plan.omitted,
    digest:digest(plan),walk:counts.reduce((total,p)=>total+p.walkSamples,0),vertices:counts.reduce((total,p)=>total+p.vertices,0),vehicle,...slices});
}
assert.equal(new Set(outcomes.map(item=>item.digest)).size,outcomes.length);
const baseline=planOrganicDistrict(BASE);
assert(baseline.status==='planned');
const shallow=planOrganicDistrictParcels(baseline,measureOrganicDistrictNative,{...DEFAULT_ORGANIC_DISTRICT_PARCEL_RECIPE,parcelDepth:12});
assert.deepEqual(shallow,{status:'no-fit',reason:'required-use',use:'workshop'});
const missing=planOrganicDistrictParcels(baseline,(use,seed)=>use==='bank'?null:measureOrganicDistrictNative(use,seed));
assert.deepEqual(missing,{status:'no-fit',reason:'required-use',use:'bank'});
const optional=planOrganicDistrictParcels(baseline,(use,seed)=>use==='court'?null:measureOrganicDistrictNative(use,seed));
assert(optional.status==='planned'&&optional.omitted.includes('court'));
const baselineParcel=planOrganicDistrictParcels(baseline,measureOrganicDistrictNative);
assert(baselineParcel.status==='planned'&&baselineParcel.descriptor.id!==optional.descriptor.id);
const sameShapeOtherRecipe=planOrganicDistrictParcels(baseline,(use,seed)=>{
  const local=measureOrganicDistrictNative(use,seed);
  return local && use==='shop'?{...local,recipeId:local.recipeId+'/alternate'}:local;
});
assert(sameShapeOtherRecipe.status==='planned'&&sameShapeOtherRecipe.descriptor.id!==baselineParcel.descriptor.id);
console.log(JSON.stringify({outcomes,noFit:[shallow,missing],optionalOmitted:optional.omitted},null,2));
