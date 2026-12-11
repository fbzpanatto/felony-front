import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {buildCurvedCorridor,corridorCellFaces,projectCorridorPoint} from '../../../../src/app/models/curved-corridor';
type Point={x:number;z:number};
type Rect={x0:number;x1:number;z0:number;z1:number};
const road=buildCurvedCorridor();
const asphalt=[12,13,14,15].flatMap(j=>corridorCellFaces(road,0,j)).filter(face=>face.surface==='carriageway').map(face=>face.vertices);
function clip(poly:readonly Point[], axis:'x'|'z', boundary:number, direction:1|-1):Point[] {
  const covered:Point[]=[];
  poly.forEach((p,index)=>{
    const q=poly[(index+1)%poly.length];
    const dp=(p[axis]-boundary)*direction, dq=(q[axis]-boundary)*direction;
    if(dp>=0)covered.push(p);
    if((dp>0&&dq<0)||(dq>0&&dp<0)){
      const t=dp/(dp-dq);
      covered.push({x:p.x+(q.x-p.x)*t,z:p.z+(q.z-p.z)*t});
    }
  });
  return covered;
}
function signedArea(poly:readonly Point[]):number {
  const origin=poly[0];
  if(!origin)return 0;
  return poly.reduce((area,p,index)=>{
    const q=poly[(index+1)%poly.length];
    return area+(p.x-origin.x)*(q.z-origin.z)-(q.x-origin.x)*(p.z-origin.z);
  },0)*.5;
}
function exactArea(r:Rect):number {
  if(r.z0>=1170||r.z1<=990)return 0;
  return asphalt.reduce((sum,poly)=>sum+Math.abs(signedArea(clip(clip(clip(clip(poly,
    'x',r.x0,1),'x',r.x1,-1),'z',Math.max(990,r.z0),1),'z',Math.min(1170,r.z1),-1))),0);
}
const input=JSON.parse(readFileSync(process.argv[2],'utf8'));
const actual=input.site.filter((c:{key:string})=>['0,12','0,13','0,14','0,15'].includes(c.key));
const footprints:{cell:string;kind:string;builder:number;area:number;rect:Rect}[]=[];
const solids:{cell:string;tag?:number;area:number;rect:Rect; entity?:unknown}[]=[];
for(const cell of actual){
  for(const lot of cell.lots){
    for(const m of lot.marks){
      if(m.key!=='@pegada')continue;
      const area=exactArea(m.rect);
      if(area>1e-8)footprints.push({cell:cell.key,kind:lot.kind,builder:lot.builder,area,rect:m.rect});
    }
  }
  for(const s of cell.solids){
    const area=exactArea(s.rect);
    if(area>1e-8)solids.push({cell:cell.key,tag:s.tag,area,rect:s.rect,entity:cell.breakables.find((b:{tag:number})=>b.tag===s.tag)?.entity});
  }
}
assert.equal(footprints.length,1);
assert.equal(footprints[0].cell,'0,13');
assert.equal(footprints[0].builder,5);
assert.equal(solids.length,5);
assert.equal(solids.filter(s=>!!s.entity).length,4);
const direct=input.rays.filter((r:{solidCollisionAtRadius04:boolean;proposedHeight:number})=>r.proposedHeight===0&&r.solidCollisionAtRadius04).map((r:{x:number;z:number;buildingAt:boolean;mountedHighest:{material:string;y:number}[]})=>[r.x,r.z,r.buildingAt,r.mountedHighest[0].material,r.mountedHighest[0].y]);
assert.equal(direct.length,6);
assert(direct.some((r:unknown[])=>r[0]===20.5&&r[1]===1076&&r[2]===true));
assert.equal(input.anchors.length,2);
assert(input.anchors.every((a:{heads:{headVisible:boolean;poleHasCollision:boolean}[];fourArms:boolean[]})=>a.heads.length===4&&a.heads.every(h=>h.headVisible&&h.poleHasCollision)&&a.fourArms.every(Boolean)));
const translatedPoleOffsets=[1012,1068,1092,1148].map(z=>({z, offset:projectCorridorPoint(road,{x:14.35,z})?.offset}));
assert(translatedPoleOffsets.every(p=>typeof p.offset==='number'&&p.offset<13.8));
const endpointStates=input.anchors.map((a:{phases:{ns:string;ew:string}[]})=>[...new Set(a.phases.map(p=>p.ns+'/'+p.ew))].sort());
const evidence={footprints,solids,direct,endpointStates,translatedPoleOffsets};
const serialized=JSON.stringify(evidence);
console.log(serialized);
console.log(createHash('sha256').update(serialized).digest('hex'));
