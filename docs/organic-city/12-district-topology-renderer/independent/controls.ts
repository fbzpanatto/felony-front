import assert from 'node:assert/strict';
import { organicJunctionLayout } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-junction-layout';
import {clip,posArea,rect,type Point} from './geometry';

const center={x:0,z:0}, apr={minX:-26,maxX:26,minZ:-26,maxZ:26};
const dirs=[{x:1,z:0},{x:-1,z:0},{x:0,z:1},{x:0,z:-1}];
function runs(arms:readonly Point[]) {
  const result=organicJunctionLayout(center,apr,arms.map(outward=>({outward,halfWidth:3.8,sidewalkWidth:2.2})),[]);
  const paved=result.pavement.reduce((a,p)=>a+posArea(p),0), pavedRatio=paved/posArea(rect(apr));
  const physical=[...result.pavement,...result.walk,...result.landscape];
  assert(Math.abs(physical.reduce((a,p)=>a+posArea(p),0)-posArea(rect(apr)))<1e-6);
  for(let i=0;i<physical.length;i++)for(let j=i+1;j<physical.length;j++)assert(posArea(clip(physical[i],physical[j]))<1e-6,`Overlapping polygon ${result.classify}`);
  assert(pavedRatio<0.30);
  for(const dir of dirs){
    const p={x:dir.x*25.5,z:dir.z*25.5}, small=rect({minX:p.x-0.01,maxX:p.x+0.01,minZ:p.z-0.01,maxZ:p.z+0.01});
    const amount=result.pavement.reduce((a,t)=>a+posArea(clip(t,small)),0);
    assert((amount>1e-7)===arms.includes(dir),`${result.classify} false/missing arm at ${JSON.stringify(p)}`);
  }
  return {kind:result.classify,paved,pavedRatio};
}
const terminal=runs([dirs[0]]), straight=runs(dirs.slice(0,2)), fourWay=runs(dirs);
assert.equal(terminal.kind,'terminal');assert(terminal.paved>197.6&&terminal.paved<224);
assert.equal(straight.kind,'straight');assert(Math.abs(straight.paved-395.2)<1e-6);
assert.equal(fourWay.kind,'four-way');assert(Math.abs(fourWay.paved-732.64)<1e-6);
console.log(JSON.stringify({terminal,straight,fourWay},null,2));
