import {organicDistrictOccupancy} from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-district-occupancy';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Vector3} from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/node_modules/three/build/three.module.js';
import {createHash} from 'node:crypto';
import {planOrganicDistrict,DEFAULT_ORGANIC_DISTRICT_RECIPE} from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-district';
import {planOrganicDistrictParcels,DENSE_ORGANIC_DISTRICT_PARCEL_RECIPE,sliceOrganicDistrictParcels} from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-district-parcels';
import {buildOrganicDistrictPhysicalSurface,sampleOrganicDistrictSurface} from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-district-surfaces';
import {measureOrganicDistrictNative,materializeOrganicDistrictNative} from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/city/organic-district-native';
import {organicPolygonContains} from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-junction-layout';
import {organicDistrictPaint} from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/city/organic-district-surfaces';
const hash=(x:unknown)=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
type Box={minX:number;minZ:number;maxX:number;maxZ:number};
const eps=1e-6;
const interior=(a:Box,b:Box)=>Math.min(a.maxX,b.maxX)-Math.max(a.minX,b.minX)>eps&&Math.min(a.maxZ,b.maxZ)-Math.max(a.minZ,b.minZ)>eps;
const contains=(a:Box,b:Box)=>a.minX<=b.minX+eps&&a.maxX>=b.maxX-eps&&a.minZ<=b.minZ+eps&&a.maxZ>=b.maxZ-eps;
const area=(a:Box)=>(a.maxX-a.minX)*(a.maxZ-a.minZ);
const recipes=JSON.parse(readFileSync('/tmp/fg-density-independent/baseline.json','utf8'));
console.log(JSON.stringify(recipes.map((baseline:any)=>{
 const district=planOrganicDistrict(baseline.recipe);
 assert.equal(district.status,'planned');
 assert.equal(hash(district),baseline.graph);
 const sparse=planOrganicDistrictParcels(district,measureOrganicDistrictNative);
 assert.equal(sparse.status,'planned');
 assert.equal(hash(sparse),baseline.sparse);
 const dense=planOrganicDistrictParcels(district,measureOrganicDistrictNative,DENSE_ORGANIC_DISTRICT_PARCEL_RECIPE);
 assert.equal(dense.status,'planned');
 assert.deepEqual(dense.facilities,sparse.facilities);
 assert.deepEqual(dense.parcels.slice(0,sparse.parcels.length),sparse.parcels);
 assert.deepEqual(dense.recovery,sparse.recovery);
 const surface=buildOrganicDistrictPhysicalSurface(district,dense);
 assert.equal(hash(surface.walkLinks),baseline.walkLinks);
 assert.equal(hash(surface.surfaces.filter(x=>['road','junction','crossing-ramp','driveway'].includes(x.kind))),baseline.roads);
 assert.equal(hash(organicDistrictPaint(district)),baseline.paint);
 const owners=new Map<string,number>();
 const fragmentAreas=new Map<string,number>();
 const walked=new Map(surface.walkLinks.map(link=>[link.id,link]));
 const workshop=dense.parcels.find(p=>p.use==='workshop')!.vehicleArrival!;
 const reservations=district.reservations.map(r=>r.bounds);
 let vertexCount=0, walkSamples=0, markSamples=0;
 for(const cell of dense.cells){
   const slice=sliceOrganicDistrictParcels(dense,cell);
   for(const ref of slice.references) if(ref.owned) owners.set(ref.id,(owners.get(ref.id)??0)+1);
   for(const frag of slice.supports) fragmentAreas.set(frag.id,(fragmentAreas.get(frag.id)??0)+area(frag.bounds));
 }
 const point=new Vector3();
 for(const [index,parcel] of dense.parcels.entries()){
   const {support,placement,walk}=parcel;
   assert.equal(owners.get(placement.id),1);
   assert(Math.abs(fragmentAreas.get(support.id)!-area(support.bounds))<eps);
   for(const other of dense.parcels.slice(index+1)) assert(!interior(support.bounds,other.support.bounds),'parcel overlap');
   if(index>=sparse.parcels.length){
     for(const mask of [...reservations,...workshop.sweptBounds,workshop.sidewalk.bounds]) assert(!interior(support.bounds,mask),'infill overlaps reservation');
     if(walk&&parcel.use!=='bench') assert(!placement.colliders.some(c=>interior(c,walk.bounds)),'entry collider');
   }
   assert(contains(support.bounds,placement.visualBounds),'visual exceeds parcel');
   for(const c of placement.colliders) assert(contains(support.bounds,c),'collider exceeds parcel');
   const native=materializeOrganicDistrictNative(parcel.use,placement.seed,placement.pose);
   assert(native);
   assert.equal(native.recipeId,placement.recipeId);
   assert.equal(native.colliders.length,placement.colliders.length); for(const [i,c] of native.colliders.entries())assert(contains(c,placement.colliders[i])&&contains(placement.colliders[i],c));
   for(const {geo,matrix} of native.parts) {
     const vertices=geo.getAttribute('position');
     for(let i=0;i<vertices.count;i++){
       point.fromBufferAttribute(vertices,i).applyMatrix4(matrix);
       const v=placement.visualBounds;
       assert(point.x>=v.minX-eps&&point.x<=v.maxX+eps&&point.z>=v.minZ-eps&&point.z<=v.maxZ+eps&&point.y>=v.minY-eps&&point.y<=v.maxY+eps,'native vertex outside replay envelope');
       vertexCount++;
     }
   }
   if(!walk)continue;
   assert(walked.has(walk.publicLinkId));
   const [a,b]=walk.points;
   for(let i=0;i<=16;i++) {
     const t=i/16; const read=sampleOrganicDistrictSurface(surface,a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t);
     assert(read&&!read.isRoad&&Math.abs(read.y-(a.y+(b.y-a.y)*t))<eps,'unsupported approach');
     walkSamples++;
   }
 }
 for(const mark of organicDistrictPaint(district,true)) {
   const mean=mark.points.reduce((p,q)=>({x:p.x+q.x/mark.points.length,z:p.z+q.z/mark.points.length}),{x:0,z:0});
   for(const point of [...mark.points,mean]){
     const x=point.x*.999+mean.x*.001, z=point.z*.999+mean.z*.001;
     assert(sampleOrganicDistrictSurface(surface,x,z)?.isRoad,JSON.stringify({msg:'paint spills past physical asphalt',x,z,mark,sample:sampleOrganicDistrictSurface(surface,x,z)}));
     markSamples++;
   }
 }
 const yellow=organicDistrictPaint(district,true).filter(mark=>mark.material==='pilotPaintYellow').map(m=>m.points);
 let joined=0;
 for(const layout of surface.layouts.filter(x=>x.classify==='elbow')){
   const j=district.junctions.find(x=>x.nodeId===layout.nodeId)!;
   const [incoming,outgoing]=j.movements;
   const ends=[[incoming.path[0].from,outgoing.path.at(-1)!.to],[incoming.path.at(-1)!.to,outgoing.path[0].from]];
   const node=district.nodes.find(x=>x.id===j.nodeId)!;
   for(const [a,b] of ends){
     const mean={x:(a.x+b.x)/2,z:(a.z+b.z)/2}, d=layout.apron.maxX-node.x;
     for(const t of [-.1,.1]) {
       const x=mean.x+(mean.x-node.x)*t/d, z=mean.z+(mean.z-node.z)*t/d;
       assert(yellow.some(p=>organicPolygonContains(p,{x,z})||organicPolygonContains([...p].reverse(),{x,z})),'center paint discontinuous at elbow arm');
       joined++;
     }
   }
 }
 const counts=organicDistrictOccupancy(dense);
 assert(counts.buildings>=24&&counts.interiorBuildings>0&&counts.frontageSides>=10,'insufficient occupied sides');
 return {seed:baseline.recipe.seed,...counts,vertexCount,walkSamples,markSamples,joined,retains:baseline};
}),null,2));
