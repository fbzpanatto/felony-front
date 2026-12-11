import assert from 'node:assert/strict';
import { materializeOrganicDistrictNative, measureOrganicDistrictNative } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/city/organic-district-native';
import { boundsOf, signature } from './native';
import { containsBox, containsPoint, deepFrozen, TOLERANCE, type Point } from './geometry';

const USES = ['home','workshop','bank','police','shop','court','bench','lamp','tree'] as const;
const POSES = [
  {x:0,y:0,z:0,yaw:0},
  {x:319.1,y:0.2,z:-842.9,yaw:Math.PI/2},
  {x:-80234.7,y:0.2,z:80119.6,yaw:Math.PI},
  {x:-40,y:0.2,z:40,yaw:-Math.PI/2},
];
let vertices = 0;
let appearances = 0;
const used: {use:string;name:string;seed:number;parts:number;minY:number;maxY:number;source:string|null;grounding:number}[] = [];
const samples: Array<{use:(typeof USES)[number]; seed:number; signature:string}> = [];
for (const use of USES) for (const seed of [17, 124017, 0xffffffff]) {
  const asset = measureOrganicDistrictNative(use,seed);
  const local = materializeOrganicDistrictNative(use,seed);
  assert(asset && local, `Native recipe unavailable ${use}/${seed}`);
  deepFrozen(asset);
  assert.deepEqual(asset.bounds,local.bounds);
  assert.deepEqual(asset.colliders,local.colliders);
  assert.equal(asset.recipeId,local.recipeId);
  if (asset.entry !== null) {
    assert(use === "bench" || asset.entry.z > asset.bounds.maxZ);
    assert(asset.colliders.every(box=>!containsPoint(box,asset.entry!)));
    if (use !== "bench") {
      assert(local.frontage);
      assert(local.parts.some(part=>part.key===local.frontage!.key));
    }
  }
  if (use === 'bench') {
    assert.equal(local.seats.length,2);
    assert(local.seats.every(seat=>!asset.colliders.some(box=>containsPoint(box,seat.approach))));
  }
  for (const pose of POSES) {
    const materialized = materializeOrganicDistrictNative(use,seed,pose);
    assert(materialized);
    const actual = boundsOf(materialized.parts);
    assert(containsBox(materialized.bounds,actual.bounds),JSON.stringify({use,seed,pose,actual:actual.bounds,materialized:materialized.bounds}));
    assert(actual.bounds.minY>=materialized.minY-TOLERANCE);
    assert(actual.bounds.maxY<=materialized.maxY+TOLERANCE);
    const c=Math.round(Math.cos(pose.yaw)),s=Math.round(Math.sin(pose.yaw));
    const world=({x,z}:Point)=>({x:pose.x+c*x+s*z,z:pose.z+c*z-s*x});
    assert.equal(materialized.entry?.x,asset.entry ? world(asset.entry).x : undefined);
    assert.equal(materialized.entry?.z,asset.entry ? world(asset.entry).z : undefined);
    vertices += actual.vertices;
    appearances++;
  }
  const first = signature(local.parts);
  samples.push({use,seed,signature:first});
  used.push({use,seed,name:asset.recipeId,parts:local.parts.length,minY:asset.minY,maxY:asset.maxY,source:local.frontage?.key ?? null,grounding:local.frontage?.point.y ?? 0});
}
for (const {use,seed,signature:want} of samples.reverse()) assert.equal(signature(materializeOrganicDistrictNative(use,seed)!.parts),want);
assert.equal(materializeOrganicDistrictNative('workshop',17,{...POSES[0],yaw:0.1}),null);
assert.equal(materializeOrganicDistrictNative('workshop',17,{...POSES[0],x:NaN}),null);
console.log(JSON.stringify({parts:used,appearances,vertices},null,2));
