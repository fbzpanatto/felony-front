import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {buildCurvedCorridor, corridorCellFaces, projectCorridorPoint, sampleCorridorAt, sampleCorridorLane} from '../../../src/app/models/curved-corridor';
import {legacyRoadEdge} from '../../../src/app/models/legacy-road-edge';

const road=buildCurvedCorridor();
const parts=[15,13,12,14].map(j=>({j,faces:corridorCellFaces(road,0,j)})).sort((a,b)=>a.j-b.j);
const faces=parts.flatMap(p=>p.faces);
const hash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
assert.equal(hash(parts),hash([12,13,14,15].map(j=>({j,faces:corridorCellFaces(buildCurvedCorridor(),0,j)}))));
assert.equal(new Set(faces.map(x=>x.id)).size,faces.length);

type Point={x:number,z:number};
const offsets=[-19,-13.8,13.8,19];
const boundaryBands=offsets.map(d=>road.stations.map(s=>sampleCorridorAt(road,s.station,d)!));
function cross(a:Point,b:Point,o:Point): number {return (a.x-o.x)*(b.z-o.z)-(b.x-o.x)*(a.z-o.z);}
function area(list:readonly Point[]):number {
 const o=list[0]; let s=0;
 for(let i=1;i<list.length-1;i++)s+=cross(list[i],list[i+1],o);
 return s/2;
}
function scan(path:readonly Point[],z:number,closed:boolean):number[] {
 const hits=[];
 for(let i=0;i<path.length-Number(!closed);i++) {
  const a=path[i], b=path[(i+1)%path.length];
  if((a.z<=z)===(b.z<=z))continue;
  hits.push(a.x+(b.x-a.x)*(z-a.z)/(b.z-a.z));
 }
 return hits.sort((a,b)=>a-b);
}
const bands=['sidewalk-negative','carriageway','sidewalk-positive'] as const;
const pixelsPerMeter=11;
let areaError=0, largestSliceError=0, horizontalChecks=0, roundTripStation=0, roundTripOffset=0;
for(const [n,band] of bands.entries()){
 const cut=faces.filter(f=>f.surface===band);
 const outside=boundaryBands[n],inside=boundaryBands[n+1];
 const uncut=[...inside,...outside.slice().reverse()];
 const expected=area(uncut);
 const actual=cut.reduce((sum,f)=>{
  const faceArea=area(f.vertices);
  assert(faceArea>0);
  assert(f.vertices.every(v=>v.y===(band==='carriageway'?0:.2)));
  return sum+faceArea;
 },0);
 areaError=Math.max(areaError,Math.abs(actual-expected));
 for(let i=0;i<pixelsPerMeter*240;i++){
  const z=960+(i+.517)/pixelsPerMeter, owners=parts.find(p=>Math.abs(z-p.j*80)<40)!;
  const left=scan(outside,z,false)[0],right=scan(inside,z,false)[0];
  const all=owners.faces.filter(f=>f.surface===band).flatMap(f=>{
   const hits=scan(f.vertices,z,true);
   assert(hits.length===0||hits.length===2);
   return hits.length?[{a:hits[0],b:hits[1]}]:[];
  }).sort((a,b)=>a.a-b.a);
  assert(all.length>0);
  largestSliceError=Math.max(largestSliceError,Math.abs(left-all[0].a),Math.abs(right-all[all.length-1].b));
  for(let k=1;k<all.length;k++)largestSliceError=Math.max(largestSliceError,Math.abs(all[k].a-all[k-1].b));
  horizontalChecks++;
 }
}
assert(areaError<1e-8);
assert(largestSliceError<1e-8);

const seamSignatures=[];
for(let i=0;i<parts.length-1;i++) {
 const seam=1000+80*i;
 const boundary=(n:number)=>Array.from(new Set(parts[n].faces.flatMap(f=>f.vertices.filter(v=>v.z===seam).map(v=>JSON.stringify(v))))).sort();
 const first=boundary(i),second=boundary(i+1);
 assert.deepEqual(first,second);
 assert.equal(first.length,6);
 seamSignatures.push(hash(first));
}

let terrainChecks=0, outside=0;
for(let k=0;k<1440;k++){
 const z=960+(k+.181)/6;
 const [extL,curbL,curbR,extR]=boundaryBands.map(path=>scan(path,z,false)[0]);
 for(let l=0;l<83;l++){
  const x=-31+(l+.491)*.72;
  if([extL,curbL,curbR,extR].some(a=>Math.abs(a-x)<1e-8))continue;
  const pose=projectCorridorPoint(road,{x,z});
  if(x<extL||x>extR){assert.equal(pose,null);outside++;}
  else{
   assert(pose);
   assert.equal(pose.y,x<curbL||x>curbR?.2:0);
   assert(Math.hypot(pose.x-x,pose.z-z)<2e-9);
  }
  terrainChecks++;
 }
}

let pairedLaneSamples=0;
for(const lane of road.lanes){
 const end=lane.direction===1?0:road.length;
 const node=lane.direction===1?road.start:road.end;
 const edge=legacyRoadEdge(node,{i:node.i,j:node.j+lane.direction})!;
 assert.equal(edge.road!.lanes.find(l=>l.direction===lane.direction&&l.index===lane.index)?.x,sampleCorridorLane(road,lane.id,end)?.x);
 for(let k=0;k<=600;k++){
  const s=road.length*(k/600), p=sampleCorridorLane(road,lane.id,s)!, baseline=sampleCorridorAt(road,s,lane.offset)!;
  assert.equal(p.x,baseline.x); assert.equal(p.z,baseline.z);
  assert(Math.abs(p.tangent.x-lane.direction*baseline.tangent.x)<1e-12);
  assert(Math.abs(p.tangent.z-lane.direction*baseline.tangent.z)<1e-12);
  const recovered=projectCorridorPoint(road,p)!;
  roundTripStation=Math.max(roundTripStation,Math.abs(recovered.station-s));
  roundTripOffset=Math.max(roundTripOffset,Math.abs(recovered.offset-lane.offset));
  pairedLaneSamples++;
 }
}
assert(roundTripStation<1e-8&&roundTripOffset<1e-8);
for(const bad of [NaN,Infinity,-Infinity,Number.MAX_VALUE]) {
 assert.equal(projectCorridorPoint(road,{x:bad,z:1080}),null);
 assert.equal(sampleCorridorAt(road,3,bad),null);
 assert.equal(sampleCorridorAt(road,bad,3),null);
}
assert.equal(sampleCorridorLane(road,'unregistered-lane',100),null);
console.log(JSON.stringify({faces:faces.length, horizontalChecks, terrainChecks,outside,pairedLaneSamples,areaError,largestSliceError,roundTripStation,roundTripOffset,edgeLength:road.length,meshHash:hash(parts),seamSignatures}));
