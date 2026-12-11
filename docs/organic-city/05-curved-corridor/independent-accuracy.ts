import assert from 'node:assert/strict';
import {buildCurvedCorridor,sampleCorridorAt} from '../../../src/app/models/curved-corridor';

const road=buildCurvedCorridor();
function analytical(z:number) {
 const q=(z-1080)/90;
 const w=Math.max(1-q*q,0);
 const x=7*w**3;
 const xp=-42*q*w*w/90;
 const xpp=42*w*(5*q*q-1)/8100;
 const h=Math.hypot(1,xp);
 return {x,tx:xp/h,tz:1/h,k:xpp/h**3,h};
}
const path=[0], step=.005;
for(let i=1;i<=48000;i++){
 const p=960+(i-1)*step;
 path.push(path.at(-1)!+step*(analytical(p).h+4*analytical(p+step*.5).h+analytical(p+step).h)/6);
}
const referenceLength=path.at(-1)!;
function inverse(s:number) {
 const m=path.findIndex(a=>a>=s);
 if(m===0)return 960;
 assert(m>0);
 return 960+step*(m-1+(s-path[m-1])/(path[m]-path[m-1]));
}
let error=0, headingError=0, curvatureError=0, tangentVsChord=0;
for(let j=0;j<11999;j++){
 const s=road.length*(j/12000);
 const z=inverse(s);
 const c=analytical(z);
 for(const d of [-19,-16.6,-13.8,-10.35,-3.45,0,3.45,10.35,13.8,16.6,19]){
  const p=sampleCorridorAt(road,s,d)!;
  error=Math.max(error,Math.hypot(p.x-(c.x+c.tz*d),p.z-(z-c.tx*d)));
  headingError=Math.max(headingError,Math.abs(Math.atan2(p.tangent.x,p.tangent.z)-Math.atan2(c.tx,c.tz)));
  curvatureError=Math.max(curvatureError,Math.abs(p.curvature-c.k/(1-c.k*d)));
 }
}
for(let i=1;i<road.stations.length;i++){
 const a=road.stations[i-1], b=road.stations[i];
 for(const d of [-19,0,19]){
  const chordStart=sampleCorridorAt(road,a.station,d)!, chordEnd=sampleCorridorAt(road,b.station,d)!;
  const chordAngle=Math.atan2(chordEnd.x-chordStart.x,chordEnd.z-chordStart.z);
  for(const p of [chordStart,chordEnd]) tangentVsChord=Math.max(tangentVsChord,Math.abs(chordAngle-Math.atan2(p.tangent.x,p.tangent.z)));
 }
}
assert(error<.02);
assert(Math.abs(referenceLength-road.length)<1e-7);
console.log(JSON.stringify({referenceLength,error,headingErrorRad:headingError,curvatureErrorMidInterval:curvatureError,tangentVsChordMaxRad:tangentVsChord,exclusiveStepBound:Math.max(...road.stations.slice(1).map((a,i)=>a.station-road.stations[i].station))}));
