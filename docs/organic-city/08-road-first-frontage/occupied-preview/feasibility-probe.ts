import assert from 'node:assert/strict';
import { Box3, Matrix4, Vector3 } from 'three';
import { buildCorridorParcelPlan } from '../../../../src/app/models/corridor-parcels';
import { buildCurvedCorridor, sampleCorridorAt, projectCorridorPoint } from '../../../../src/app/models/curved-corridor';
import { CONFIG } from '../../../../src/app/models/constants';
import { Lot } from '../../../../src/app/services/city/lot';
import { buildUnit, type ShopSink, type BuildingType } from '../../../../src/app/services/city/shophouse';
import { LATIN } from '../../../../src/app/services/city/styles/latin';
import { pilotTree } from '../../../../src/app/services/city/pilot-flora';
import { FICUS } from '../../../../src/app/services/city/flora';
import type { Buckets } from '../../../../src/app/services/city/buckets';
import { benchGeometry } from '../../../../src/app/services/city/bench-geometry';
import { CROSSWALK, STOP_BAR, buildLampPost, buildLampHead, buildLampLens } from '../../../../src/app/services/graphics/signal-lamp-geometry';

const road = buildCurvedCorridor();
const groundX = CONFIG.CHUNK/2;
const height = road.sidewalk.height;
const choices = ['colonial', 'casario', 'shop'] as const;
function geometryBounds(geometry, x, y, z, sx=1, sy=1, sz=1, ry=0) {
  assert(geometry.index && geometry.getAttribute('position') && geometry.getAttribute('normal') && geometry.getAttribute('uv'));
  geometry.computeBoundingBox();
  assert(geometry.boundingBox);
  return geometry.boundingBox.clone().applyMatrix4(new Matrix4().makeTranslation(x,y,z)
    .multiply(new Matrix4().makeRotationY(ry)).multiply(new Matrix4().makeScale(sx,sy,sz)));
}
function ordinary(margin: number) {
  const plan = buildCorridorParcelPlan({ seed: '0'.repeat(32), blockDepth: 24, frontSetback: Lot.WALK,
    reservation: { crosswalk: CROSSWALK, stopBar: STOP_BAR, frontageMargin: margin } });
  assert.equal(plan.status, 'planned');
  const geometries = new Set();
  const materialKeys = new Set<string>();
  const byRows = new Map<number, number>();
  let pieces = 0, triangles = 0, workshop = 0, minClear = Infinity, minGroundY = Infinity, maxLot = 0, crosses = 0, roof = 0, minForecourtGap = Infinity, multiCell = 0, trees = 0, minCanopyGap = Infinity;
  for (const lot of plan.lots) {
    if (lot.use === 'open-space') continue;
    assert(lot.buildable);
    const {minX,maxX,minZ,maxZ} = lot.bounds;
    maxLot = Math.max(maxLot, Math.abs(minX), Math.abs(maxX));
    const crossesZ = Math.floor((minZ + 40)/80) !== Math.floor((maxZ + 40)/80);
    if (crossesZ) crosses++;
    if (crossesZ || Math.floor((minX + 40)/80) !== Math.floor((maxX + 40)/80)) multiCell++;
    const building = new Lot((minX + maxX)/2, (minZ + maxZ)/2, maxX - minX, maxZ - minZ, lot.facing, 6.4, false, false);
    const isWorkshop = lot.use === 'workshop';
    const floors = isWorkshop ? 1 : lot.slot % 2 + 1;
    const type: BuildingType = isWorkshop ? 'workshop' : choices[(lot.slot + (lot.side > 0 ? 1 : 0)) % choices.length];
    if (isWorkshop) workshop++;
    const x = (lot.buildable.minX + lot.buildable.maxX)/2, z = (lot.buildable.minZ + lot.buildable.maxZ)/2;
    const footprint = building.footprint({x,z,sx:isWorkshop?12:10,sz:isWorkshop?16:12}, 0.005);
    if (isWorkshop) assert.deepEqual(footprint, plan.workshop.footprint);
    const bounds = new Box3();
    const row = Math.floor((z + 40)/80);
    const add = (k: string, box: Box3, tri: number) => {
      materialKeys.add(k); bounds.union(box); pieces++; triangles += tri; byRows.set(row, (byRows.get(row) ?? 0)+1);
    };
    const sink: ShopSink = {
      proceduralOnly: true,
      box(k, x,y,z,sx,sy,sz) {
        add(k, new Box3().setFromCenterAndSize(new Vector3(x,y+height,z),new Vector3(sx,sy,sz)), 12);
      },
      geo(k,g,x,y,z,sx,sy,sz,ry) {
        geometries.add(g);
        add(k, geometryBounds(g, x,y+height,z,sx,sy,sz,ry), g.index!.count/3);
      },
    };
    buildUnit(sink, {type,zone:isWorkshop?'industrial':'commercial',rect:footprint,floors}, false,-lot.side,83+lot.slot, true,true,true,LATIN);
    const clear = Math.min(bounds.min.x-minX,maxX-bounds.max.x,bounds.min.z-minZ,maxZ-bounds.max.z);
    assert(clear > 0, lot.id + ' ' + type);
    const face = lot.side < 0 ? -bounds.max.x : bounds.min.x;
    const frontage = [(lot.side < 0 ? -maxX : minX), face];
    const forecourtGap = frontage[1]-frontage[0];
    assert(forecourtGap > 0);
    minForecourtGap = Math.min(minForecourtGap, forecourtGap);
    minClear = Math.min(minClear,clear);
    minGroundY = Math.min(minGroundY,bounds.min.y);
    roof = Math.max(roof,bounds.max.y);
    if (!isWorkshop && lot.slot%2 === 0) {
      const treeX=lot.side*(frontage[0]+forecourtGap/2), treeZ=z;
      const tree = new Box3();
      const treeSink = {
        quad(_k: string,x: number,_y: number,z: number,sx: number,sz: number) {
          tree.expandByPoint(new Vector3(x-sx/2,height,z-sz/2));tree.expandByPoint(new Vector3(x+sx/2,height,z+sz/2));
        },
        in(_layer: number,emit: () => void) {emit();},
        geo(_k: string,g,x: number,y: number,z: number,sx: number,sy: number,sz: number,ry=0) {
          tree.union(geometryBounds(g,x,y,z,sx,sy,sz,ry));
        }
      };
      pilotTree(treeSink as unknown as Buckets,FICUS,treeX,height,treeZ,2,2.35,2.8,0.6);
      const treeNear=lot.side<0?-tree.max.x:tree.min.x;
      const treeFar=lot.side<0?-tree.min.x:tree.max.x;
      const canopyGap=Math.min(treeNear-frontage[0],face-treeFar,tree.min.z-minZ,maxZ-tree.max.z);
      if (canopyGap < 0.15) continue;
      trees++;
      minCanopyGap=Math.min(minCanopyGap,canopyGap);
    }
  }
  assert.equal(workshop,1);
  return {margin, lots:plan.lots.length,pieces,triangles,geometrySources:geometries.size,materialKeys:materialKeys.size,
    maxOwnerRowPieces:Math.max(...byRows.values()),minClear,minGroundY,maxLot,maxDerivedBlockX:Math.max(...plan.blocks.flatMap(x=>x.back.map(p=>Math.abs(p.x)))),crosses,multiCell,trees,roof,minForecourtGap,minCanopyGap};
}
function roles() {
  const result = [];
  for (const side of [-1,1]) {
    for (const station of [55,105,155,185]) {
      const pose=sampleCorridorAt(road,station,side*14.35)!;
      const square=[-0.30,0.30].flatMap(x=>[-0.30,0.30].map(z=>projectCorridorPoint(road,{x:pose.x+x,z:pose.z+z})!));
      assert(square.every(c=>c.y===height && side*c.offset >= road.carriagewayWidth/2 && side*c.offset<15.7));
      const yaw = Math.atan2(side*pose.tangent.x,side*pose.tangent.z);
      result.push({type:'lamp', side, station, yaw, low:Math.min(...square.map(p=>side*p.offset)), high:Math.max(...square.map(p=>side*p.offset))});
    }
    for (const station of [72,172]) {
      const pose=sampleCorridorAt(road,station,side*18.35)!;
      const yaw = Math.atan2(-side*pose.tangent.z,side*pose.tangent.x);
      const bounds=benchGeometry().reduce((b,p)=>b.union(geometryBounds(p.geo,pose.x,height,pose.z,1,1,1,yaw)),new Box3());
      const corners=[bounds.min.x,bounds.max.x].flatMap(x=>[bounds.min.z,bounds.max.z].map(z=>projectCorridorPoint(road,{x,z})!));
      assert(corners.every(c=>c?.y===height && side*c.offset>17.5 && side*c.offset<=19));
      result.push({type:'bench', side, station, low:Math.min(...corners.map(p=>side*p.offset)), high:Math.max(...corners.map(p=>side*p.offset)),
        floor:bounds.min.y});
    }
  }
  const lamp=[buildLampPost(),buildLampHead(),buildLampLens()].reduce((a,g)=>a.union(geometryBounds(g,0,0,0)),new Box3());
  return {range:result, lamp:{ min:lamp.min.toArray(), max:lamp.max.toArray() }};
}
console.log(JSON.stringify({buildings:[ordinary(0),ordinary(2)],roles:roles()}, null, 2));
