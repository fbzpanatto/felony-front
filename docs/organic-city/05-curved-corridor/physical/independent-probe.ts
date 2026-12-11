import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {buildCurvedCorridor, projectCorridorPoint} from '../../../../src/app/models/curved-corridor';
import {buildCorridorCellMesh, corridorSurfaceHeight} from '../../../../src/app/services/city/curved-corridor-mesh';
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const road = buildCurvedCorridor();
const rows = [12,13,14,15];
const color = new THREE.MeshBasicMaterial();
const materials = [color,color,color,color] as const;
const build = (order: readonly number[]) => order.map(j => {
  const cell = buildCorridorCellMesh(road, 0, j, materials);
  assert(cell);
  cell.mesh.updateMatrixWorld(true);
  return cell;
});
const cells = build(rows);
const welded = new Map<string, {uses:number,sign:number,ends:[THREE.Vector3,THREE.Vector3]}>();
const exactSeam = (z:number, row:number) => {
  const mesh = cells[row-12].mesh;
  const geometry = mesh.geometry;
  const coords = geometry.attributes.position;
  const result = new Set<string>();
  for (const group of geometry.groups) {
    for (let at=group.start; at<group.start+group.count; at++) {
      const i = geometry.index!.getX(at);
      if (coords.getZ(i)+mesh.position.z !== z) continue;
      result.add(JSON.stringify([group.materialIndex,coords.getX(i),coords.getY(i),z,...['normal','uv','corridorUv'].map(name => {
        const a = geometry.attributes[name];
        return Array.from(a.array.slice(i*a.itemSize,(i+1)*a.itemSize));
      })]));
    }
  }
  return Array.from(result).sort();
};
let triangles = 0, topArea = 0, minimumNormalAgreement = 1;
for (const {mesh} of cells) {
  const geo = mesh.geometry;
  const keyOf = ({x,y,z}:THREE.Vector3) => `${x},${y},${z}`;
  for (const attr of ['position','normal','uv','corridorUv']) assert(geo.attributes[attr].array.every(Number.isFinite));
  for (const group of geo.groups) for(let i=group.start;i<group.start+group.count;i+=3) {
    const ids = [0,1,2].map(k=>geo.index!.getX(i+k));
    const pts = ids.map(j=>new THREE.Vector3().fromBufferAttribute(geo.attributes.position,j).add(mesh.position));
    const tri = new THREE.Triangle(...pts as [THREE.Vector3,THREE.Vector3,THREE.Vector3]);
    assert(tri.getArea()>0);
    triangles++;
    const normal = tri.getNormal(new THREE.Vector3());
    if (group.materialIndex === 3) assert.equal(Math.abs(normal.y),0);
    else { assert(Math.abs(normal.y-1) < 1e-14); topArea+=tri.getArea(); }
    for (let k=0;k<3;k++) {
      const a = new THREE.Vector3().fromBufferAttribute(geo.attributes.normal,ids[k]);
      assert(Math.abs(a.length()-1)<1e-7);
      minimumNormalAgreement=Math.min(minimumNormalAgreement,a.dot(normal));
      const end1=pts[k],end2=pts[(k+1)%3], v=keyOf(end1),w=keyOf(end2);
      const ascending=v<w;
      const edge=ascending?v+';'+w:w+';'+v;
      const found=welded.get(edge);
      if(found) { found.uses++; found.sign+=ascending?1:-1; }
      else welded.set(edge,{uses:1, sign:ascending?1:-1, ends:[end1,end2]});
    }
  }
}
let perimeter = 0, interior = 0;
for(const [key,{uses,sign,ends}] of welded){
  if(uses===2){assert.equal(sign,0,key);interior++;continue;}
  assert.equal(uses,1,key);
  assert([-40,40].some(x=>ends.every(p=>p.x===x)) || [960,1200].some(z=>ends.every(p=>p.z===z)),key);
  perimeter++;
}
const seamSignatures = [1000,1080,1160].map((z,i)=>{
  const left=exactSeam(z,12+i),right=exactSeam(z,13+i);
  assert.deepEqual(left,right);assert(left.length>0);
  return digest(left);
});
assert(Math.abs(topArea-19200)<1e-8);
const meshes = cells.map(cell=>cell.mesh);
const ray = new THREE.Raycaster();
const down = new THREE.Vector3(0,-1,0);
let supportRays=0, maxHeightError=0, maxCurbOffsetError=0, curbRays=0;
for(let n=0;n<401;n++){
  const z=960.213+239.6*n/401;
  for(let j=0;j<67;j++){
    const x=-39.887+79.6*j/67+(n%13)*0.00275;
    ray.set(new THREE.Vector3(x,2,z),down);
    const hits=ray.intersectObjects(meshes);
    const expected=projectCorridorPoint(road,{x,z})?.y??0.2;
    assert.equal(corridorSurfaceHeight(road,x,z),expected);
    assert.equal(hits.length,1,JSON.stringify({x,z,expected}));
    maxHeightError=Math.max(maxHeightError,Math.abs(hits[0].point.y-expected));
    supportRays++;
  }
  for(const sign of [-1,1]) {
    ray.set(new THREE.Vector3(3.5,0.1003,z),new THREE.Vector3(sign,0,0));
    const fromInside=ray.intersectObjects(meshes);
    assert.equal(fromInside.length,1);
    const hit=fromInside[0];
    assert.equal(hit.face?.materialIndex,3);
    assert(hit.face!.normal.x*sign < -0.98);
    const projection=projectCorridorPoint(road,{x:hit.point.x,z});
    assert(projection);
    maxCurbOffsetError=Math.max(maxCurbOffsetError,Math.abs(projection.offset-sign*13.8));
    assert.equal(corridorSurfaceHeight(road,hit.point.x-sign*3e-6,z),0);
    assert.equal(corridorSurfaceHeight(road,hit.point.x+sign*3e-6,z),0.2);
    ray.set(new THREE.Vector3(3.5+sign*30,0.1003,z),new THREE.Vector3(-sign,0,0));
    const fromOutside=ray.intersectObjects(meshes);
    assert.equal(fromOutside.length,1);
    assert(fromOutside[0].face!.normal.x*sign >0.98);
    assert(fromOutside[0].distance >30-sign*(hit.point.x-3.5));
    curbRays+=2;
  }
}
assert(maxHeightError<1e-8);
assert(maxCurbOffsetError<3e-6);
const scene = new THREE.Scene();
const fresh = build([15,12,14,13]);
let releases=0, sharedReleases=0;
color.addEventListener('dispose',()=>sharedReleases++);
for (const cell of cells) {
  scene.add(cell.mesh);
  cell.mesh.geometry.addEventListener('dispose',()=>releases++);
  cell.dispose();
  cell.dispose();
  const other = fresh.find(entry=>entry.mesh.name===cell.mesh.name)!;
  assert.notEqual(other.mesh.geometry,cell.mesh.geometry);
  assert.deepEqual(other.mesh.geometry.index!.array,cell.mesh.geometry.index!.array);
  for(const key of ['position','normal','uv','corridorUv']){
    assert.deepEqual(other.mesh.geometry.attributes[key].array,cell.mesh.geometry.attributes[key].array);
  }
}
assert.equal(releases,4);
assert.equal(scene.children.length,0);
for (const cell of fresh) cell.dispose();
assert.equal(sharedReleases,0);
color.dispose();
console.log(JSON.stringify({triangles,topArea,minimumNormalAgreement,interior,perimeter,supportRays,curbRays,maxHeightError,maxCurbOffsetError,seamSignatures,releases}));
