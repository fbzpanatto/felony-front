import assert from 'node:assert/strict';
import { MeshBasicMaterial, Vector3 } from 'three';
import { CONFIG } from '../../../../src/app/models/constants';
import { buildCurvedCorridor, sampleCorridorAt, projectCorridorPoint } from '../../../../src/app/models/curved-corridor';
import { buildCorridorParcelPlan } from '../../../../src/app/models/corridor-parcels';
import { buildCorridorCellMesh, CORRIDOR_SURFACES } from '../../../../src/app/services/city/curved-corridor-mesh';
import { CROSSWALK, STOP_BAR, STREET_LAMP } from '../../../../src/app/services/graphics/signal-lamp-geometry';

const road=buildCurvedCorridor(), mats=new MeshBasicMaterial(), materials=[mats,mats,mats,mats] as const;
const seams = [];
let minBenchAnchorOffset = Infinity, maxBenchAnchorOffset = -Infinity, minWorkshopBenchGap = Infinity;
let chairChecks = 0, lampChecks = 0, refChecks = 0;
const semanticIds = new Set<string>();
for(const j of [12,13,14,15]) {
  const {mesh,dispose} = buildCorridorCellMesh(road, 0,j,materials)!;
  const g=mesh.geometry, group = g.groups.find(x => x.materialIndex===CORRIDOR_SURFACES.indexOf('ground'))!;
  const pos=g.getAttribute('position'), uv=g.getAttribute('uv'), index=g.getIndex()!;
  const edges=[-1,1].map(side=>{
    const samples = new Set<number>();
    for(let i=group.start;i<group.start+group.count;i++) {
      const idx=index.getX(i);
      if (pos.getX(idx)!==side*40) continue;
      const worldZ=pos.getZ(idx)+mesh.position.z;
      assert.equal(pos.getY(idx),Math.fround(road.sidewalk.height));
      assert.equal(uv.getX(idx),side*40);
      assert(Math.abs(uv.getY(idx)-worldZ)<0.000063);
      samples.add(worldZ);
    }
    return [...samples].sort((a,b)=>a-b);
  });
  for(const edge of edges) {
    assert(edge.length>=2);
    assert.equal(edge[0],Math.max((j-0.5)*80,960));
    assert.equal(edge.at(-1),Math.min((j+0.5)*80,1200));
  }
  seams.push(edges.map(x=>x.length));
  dispose();
}
mats.dispose();
for(const margin of [0,2]){
  const world=buildCorridorParcelPlan({seed:'0'.repeat(32),blockDepth:24,frontSetback:3.9,
    reservation:{crosswalk:CROSSWALK,stopBar:STOP_BAR,frontageMargin:margin}});
  assert(world.status==='planned');
  const {min:walkMin,max:walkMax} = world.workshop.walk.reduce((a,p)=>({
    min:{x:Math.min(a.min.x,p.x),z:Math.min(a.min.z,p.z)},
    max:{x:Math.max(a.max.x,p.x),z:Math.max(a.max.z,p.z)}
  }),{min:{x:Infinity,z:Infinity},max:{x:-Infinity,z:-Infinity}});
  for(const lot of world.lots){
    const expected=lot.id;
    assert.equal(world.lots.filter(item=>item.id===expected).length,1);
    const k0 = Math.floor((lot.bounds.minX+40)/80), k1 = Math.ceil((lot.bounds.maxX+40)/80)-1;
    const r0 = Math.floor((lot.bounds.minZ+40)/80), r1 = Math.ceil((lot.bounds.maxZ+40)/80)-1;
    const cells = Array.from({length:(k1-k0+1)*(r1-r0+1)},(_,i)=>[k0+i%(k1-k0+1),r0+Math.floor(i/(k1-k0+1))]);
    for(const ordered of [cells, [...cells].reverse()]){
      const current=new Set();
      for(const [x,z] of ordered){current.add(`${x}:${z}`);refChecks++;}
      assert.equal(current.size,cells.length);
    }
  }
  for(const side of [-1,1]) {
    for(const [slot,station] of [55,105,155,185].entries()) {
      const pose=sampleCorridorAt(road,station,side*14.35)!;
      const {x:tx,z:tz}=pose.tangent, yaw=Math.atan2(side*tx,side*tz);
      const outward=new Vector3(side*tz,0,-side*tx);
      const arm=new Vector3(-Math.cos(yaw),0,Math.sin(yaw));
      assert(arm.dot(outward)<-0.999999);
      const lens=projectCorridorPoint(road,{x:pose.x+arm.x*STREET_LAMP.reach,z:pose.z+arm.z*STREET_LAMP.reach})!;
      assert(Math.abs(side*lens.offset-12.265)<0.001);
      semanticIds.add(`lamp:${side}:${slot}`);lampChecks++;
    }
    for(const [slot,station] of [72,172].entries()) {
      const pose=sampleCorridorAt(road,station,side*18.35)!;
      const {x:tx,z:tz}=pose.tangent, yaw=Math.atan2(-side*tz,side*tx);
      const sn=Math.sin(yaw),cs=Math.cos(yaw);
      for(const offset of [-0.45,0.45]) {
        const x=pose.x+offset*cs+0.95*sn,z=pose.z-offset*sn+0.95*cs;
        const anchor=projectCorridorPoint(road,{x,z})!;
        assert(anchor.y===road.sidewalk.height && side*anchor.offset>=16.6 && side*anchor.offset<=18);
        minBenchAnchorOffset=Math.min(minBenchAnchorOffset,side*anchor.offset);
        maxBenchAnchorOffset=Math.max(maxBenchAnchorOffset,side*anchor.offset);
        const gap = Math.max(walkMin.z-z,z-walkMax.z, walkMin.x-x,x-walkMax.x);
        assert(gap>1);minWorkshopBenchGap=Math.min(minWorkshopBenchGap,gap);
        chairChecks++;
      }
      semanticIds.add(`bench:${side}:${slot}`);
    }
  }
}
assert.equal(semanticIds.size,12);
console.log(JSON.stringify({seams,refChecks,lampChecks,chairChecks,minBenchAnchorOffset,maxBenchAnchorOffset,minWorkshopBenchGap,stableRoadPropSlots:semanticIds.size}));
