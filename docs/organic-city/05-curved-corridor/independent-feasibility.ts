import assert from 'node:assert/strict';
import {stepNode, armsAt} from '../../../src/app/models/road-grid';
import {planRegion, sharedRegionPortal} from '../../../src/app/models/regional-plan';
import {roadCrossSection} from '../../../src/app/models/road-profile';
import {CONFIG} from '../../../src/app/models/constants';
import {RoadQuery} from '../../../src/app/services/city/road-query';
import {ServiceMarkers} from '../../../src/app/services/city/service-markers';
const out = {i:NaN,j:NaN};
assert(stepNode(0,12,0,1,out)); assert.deepEqual(out,{i:0,j:15});
assert(stepNode(0,15,0,-1,out)); assert.deepEqual(out,{i:0,j:12});
assert.deepEqual([12,13,14,15].map(j=>armsAt(0,j)),[15,3,3,15]);
const markers=new ServiceMarkers(null!,{homeChunkX:()=>8,homeChunkY:()=>7} as never);
for (const z of [12,13,14,15]) assert.equal(markers.vaultBranchSpot(0,z,13.8,40),null);
const key='1234567890abcdef1234567890abcdef', a={i:-2,j:1},b={i:-1,j:1};
const portal=sharedRegionPortal(key,a,b);
assert(portal);
assert.deepEqual(portal,sharedRegionPortal(key,b,a));
const wp=planRegion(key,a), ep=planRegion(key,b);
assert.equal(wp.water,null);
assert.deepEqual(wp.portals.find(p=>p.id===portal.id), portal);
assert.deepEqual(ep.portals.find(p=>p.id===portal.id), portal);
const approach=wp.edges.find(e=>e.id===wp.id+':approach:1');
assert(approach && approach.from===portal.id && approach.points[1].x<portal.x);
assert.deepEqual(portal.tangent,{x:1,z:0});
const cross=roadCrossSection('legacy-arterial-v1');
assert.equal(cross.carriagewayWidth,27.6);
assert.equal(cross.corridorWidth,80);
assert.deepEqual(cross.lanes.map(x=>x.offset),[3.45,10.35,-3.45,-10.35]);
assert(Math.abs(cross.sidewalk!.offset-16.6)<1e-11);

function evalPoint(z:number,d=0) {
 const q=(z-1080)/90, w=Math.max(1-q*q,0);
 const x=7*w**3;
 const xp=-42*q*w*w/90;
 const xpp=42*w*(5*q*q-1)/8100;
 const h=Math.hypot(1,xp);
 return {x:x+d/h,z:z-d*xp/h,h,k:xpp/h**3};
}
const maxK=42/8100;
const minRadius=1/maxK;
const busSpeed=.86*Math.sqrt(9.81*.5*(minRadius-10.35));
const cruiserSpeed=.86*Math.sqrt(9.81*2.19*(minRadius-10.35));
const sedanSpeed=.86*Math.sqrt(9.81*.96*(minRadius-10.35));
const minJacobian=1-19*maxK;
assert(minJacobian>.9);
const oldClass=new RoadQuery(()=>CONFIG.ROAD_W/2);
assert(oldClass.isOnRoad(-12,1080));
assert(!oldClass.isOnRoad(18,1080));
assert(Math.abs(-12-evalPoint(1080).x)>13.8);
assert(Math.abs(18-evalPoint(1080).x)<13.8);
function hitSeam(seam:number,d:number) {
 let lo=960,hi=1200;
 for(let k=0;k<45;k++) {const m=(lo+hi)/2;if(evalPoint(m,d).z<seam)lo=m;else hi=m;}
 const parameter=(lo+hi)/2;
 return {parameter,...evalPoint(parameter,d)};
}
const seams=[1000,1080,1160].map(s=>[-19,-13.8,0,13.8,19].map(d=>hitSeam(s,d)));
for(const [idx,st] of seams.entries()){
 assert(st.every((p,i)=> i===0 || p.x>st[i-1].x));
 assert(st.every(p=>Math.abs(p.z-[1000,1080,1160][idx])<1e-10));
 if(idx===1) assert(Math.abs(st[0].parameter-st[4].parameter)<1e-10);
 else assert(Math.abs(st[0].parameter-st[4].parameter) > .6);
}
const step=.025;
let length=0;
const stations=[{s:0,z:960}];
for(let idx=0;idx<9600;idx++) {
 const z=960+idx*step;
 length+=step*(evalPoint(z).h+4*evalPoint(z+step*.5).h+evalPoint(z+step).h)/6;
 stations.push({s:length,z:z+step});
}
assert(Math.abs(length-240.72165)<1e-4);
const selected=[960,990,1170,1200];
for(let s=4;s<length;s+=4) {
 const i=stations.findIndex(a=>a.s>=s), p=stations[i-1],n=stations[i];
 selected.push(p.z+(n.z-p.z)*(s-p.s)/(n.s-p.s));
}
selected.sort((a,b)=>a-b);
let error=0;
for(let i=1;i<selected.length;i++) for(const d of [-19,-13.8,0,13.8,19]){
 const z0=selected[i-1],z1=selected[i];
 const a=evalPoint(z0,d),b=evalPoint(z1,d);
 for(let j=1;j<20;j++){
  const p=evalPoint(z0+(z1-z0)*j/20,d);
  const vx=b.x-a.x,vz=b.z-a.z;
  error=Math.max(error,Math.abs(vx*(p.z-a.z)-vz*(p.x-a.x))/Math.hypot(vx,vz));
 }
}
assert(error<.02);
console.log(JSON.stringify({length, minRadius,minJacobian,busSpeed,cruiserSpeed,sedanSpeed,maxBandChordError:error,seamCenterline:seams.map(s=>s[2].x),seamStationDifferences:seams.map(s=>s[4].parameter-s[0].parameter),negativePortal:[portal.id,portal.x,portal.z],oldOnlyAndNewOnlyExamples:[[-12,1080],[18,1080]]}));
