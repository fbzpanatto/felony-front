import '@angular/compiler';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import * as THREE from 'three';
import { CONFIG } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/constants';
import { DEFAULT_ORGANIC_DISTRICT_RECIPE, planOrganicDistrict } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-district';
import { planOrganicDistrictParcels, sliceOrganicDistrictParcels } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-district-parcels';
import type { DistrictBounds, DistrictPoint } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-district-geometry';
import { AssetsService } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/assets.service';
import { CityService } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/city.service';
import { OrganicDistrictChunkSource } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/city/organic-district-chunks';
import { measureOrganicDistrictNative } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/city/organic-district-native';
import type { DistrictSurface } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/city/organic-district-surfaces';
import type { Chunk } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/city/chunk-mesh';
import { GameStateService } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/game-state.service';
import { GraphicsService } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/graphics.service';
import { PostProcessingService } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/services/post-processing.service';

const EPS = 0.00008;
const cellKey = (i: number, j: number) => `${i},${j}`;
const inside = (point: DistrictPoint, bounds: DistrictBounds) => point.x > bounds.minX && point.x < bounds.maxX && point.z > bounds.minZ && point.z < bounds.maxZ;
const coverage = (bounds: DistrictBounds) => (bounds.maxX - bounds.minX) * (bounds.maxZ - bounds.minZ);
const overlap = (a: DistrictBounds, b: DistrictBounds) => Math.max(0, Math.min(a.maxX, b.maxX)-Math.max(a.minX, b.minX)) * Math.max(0, Math.min(a.maxZ, b.maxZ)-Math.max(a.minZ, b.minZ));
const sample = (bounds: DistrictBounds, u = 0.381966, v = 0.271828) => ({ x: bounds.minX + u * (bounds.maxX - bounds.minX), z: bounds.minZ + v * (bounds.maxZ - bounds.minZ) });
function assert(condition: unknown, message: string): asserts condition { if (!condition) throw Error(message); }
function height(surface: DistrictSurface, point: DistrictPoint): number {
  if (!surface.grade) return surface.y;
  const { axis, curb, level } = surface.grade;
  return surface.y * Math.max(0, Math.min(1, (point[axis] - curb) / (level - curb)));
}
function hashBytes(array: ArrayBufferView | undefined) {
  let hash = 2166136261;
  if (array) for (const byte of new Uint8Array(array.buffer, array.byteOffset, array.byteLength)) hash = Math.imul(hash ^ byte, 16777619);
  return hash >>> 0;
}
function meshSignature(batch: THREE.BatchedMesh) {
  const attrs = Object.entries(batch.geometry.attributes).map(([name, value]) => [name, value.count, hashBytes(value.array)]);
  const matrix = new THREE.Matrix4();
  const transforms = Array.from({ length: batch.instanceCount }, (_, i) => batch.getMatrixAt(i, matrix).elements.slice());
  return [attrs, hashBytes(batch.geometry.index?.array), transforms];
}
type Point = DistrictPoint & { y: number };
type Triangle = readonly [Point, Point, Point];
function projected(vertices: Triangle) {
  const [a,b,c] = vertices;
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
}
function mountedTerrain(chunk: Chunk, graphics: GraphicsService): Triangle[] {
  const elevationMaterials = ['pilotAsphaltTile','pilotPave','pilotGrass'].map(key => graphics.mat[graphics.cityBatch(key).key]);
  const triangles: Triangle[] = [];
  const matrix = new THREE.Matrix4(), vertex = new THREE.Vector3();
  for (const mesh of chunk.ownedBatches) {
    const supportIds = mesh.userData['organicSupportIds'] as number[] | undefined;
    if (!supportIds?.length) continue;
    assert(elevationMaterials.includes(mesh.material as THREE.Material),'Support uses a material outside the existing asphalt/paver/grass kit');
    const attr = mesh.geometry.attributes['position'];
    const index = mesh.geometry.index;
    for (const batchId of supportIds) {
      const range = mesh.getGeometryRangeAt(mesh.getGeometryIdAt(batchId), {} as never);
      mesh.getMatrixAt(batchId,matrix).premultiply(mesh.matrixWorld);
      for(let i=range.start;i<range.start+range.count;i+=3) {
        const verts = [i, i+1, i+2].map(offset=>{
          vertex.fromBufferAttribute(attr,index ? index.getX(offset) : offset).applyMatrix4(matrix);
          return {x:vertex.x,y:vertex.y,z:vertex.z};
        }) as unknown as Triangle;
        if (projected(verts) < -1e-9 && verts.every(v=>v.y >= -EPS && v.y <= 0.2 + EPS)) triangles.push(verts);
      }
    }
  }
  return triangles;
}
function triangleY(point: DistrictPoint, vertices: Triangle): number | null {
  const [a,b,c] = vertices;
  if (point.x<Math.min(a.x,b.x,c.x) || point.x>Math.max(a.x,b.x,c.x) || point.z<Math.min(a.z,b.z,c.z) || point.z>Math.max(a.z,b.z,c.z)) return null;
  const total = projected(vertices);
  const p = { ...point, y: 0 };
  const u = projected([p,b,c])/total, v = projected([a,p,c])/total, w = projected([a,b,p])/total;
  return u>=-1e-9 && v>=-1e-9 && w>=-1e-9 ? u*a.y+v*b.y+w*c.y : null;
}
function grounded(terrain: readonly Triangle[], point: DistrictPoint, y: number, name: string) {
  const hits = terrain.map(t=>triangleY(point,t)).filter((hit): hit is number=>hit!==null);
  assert(hits.length===1 && Math.abs(hits[0]-y)<EPS, `Terrain mismatch ${name} at ${JSON.stringify({point,y,hits})}`);
}

function monitor() {
  const count = new Map<THREE.BufferGeometry | THREE.BatchedMesh, number>();
  const seenBatches = new Set<THREE.BatchedMesh>();
  const geometryDispose = THREE.BufferGeometry.prototype.dispose;
  const batchDispose = THREE.BatchedMesh.prototype.dispose;
  const addGeometry = THREE.BatchedMesh.prototype.addGeometry;
  function add(target: THREE.BufferGeometry | THREE.BatchedMesh) { count.set(target, (count.get(target) ?? 0)+1); }
  THREE.BufferGeometry.prototype.dispose=function(){ add(this); return geometryDispose.call(this); };
  THREE.BatchedMesh.prototype.dispose=function(){ add(this); return batchDispose.call(this); };
  THREE.BatchedMesh.prototype.addGeometry=function(...args){ seenBatches.add(this); return addGeometry.apply(this,args); };
  return { count, seenBatches, restore(){ THREE.BufferGeometry.prototype.dispose=geometryDispose;THREE.BatchedMesh.prototype.dispose=batchDispose;THREE.BatchedMesh.prototype.addGeometry=addGeometry; } };
}

async function assess() {
  const env = createEnvironmentInjector([AssetsService, GameStateService, PostProcessingService], null as never);
  const graphics = runInInjectionContext(env, () => new GraphicsService());
  graphics.init(document.querySelector('canvas')!);
  graphics.setQuality('high');
  const assets = env.get(AssetsService), state = env.get(GameStateService);
  const city = new CityService(graphics, state, assets);
  const signed = new URLSearchParams(location.search).has('signed');
  const district = planOrganicDistrict({ ...DEFAULT_ORGANIC_DISTRICT_RECIPE, ...(signed && {seed:'0123456789abcdef0123456789abcdef',region:{i:-2,j:1}}) });
  assert(district.status==='planned','No district');
  const parcels = planOrganicDistrictParcels(district, measureOrganicDistrictNative);
  assert(parcels.status==='planned','No parcels');
  const source = new OrganicDistrictChunkSource(graphics, district, parcels);
  city.initOrganicPreview(graphics.scene, source);
  const tracked = monitor();
  try {
    const center = district.descriptor.center;
    const pump = (p: DistrictPoint, ready: ()=>boolean, max=1500) => {
      let i=0;
      while(i<max && !ready()) { city.update(p.x,p.z);i++; }
      assert(ready(),`No stream readiness ${JSON.stringify(p)} after ${i}; mounted ${[...city.chunks.keys()]}`);
      return i;
    };
    const tick = (p: DistrictPoint, iterations = 2) => { for(let i=0;i<iterations;i++) city.update(p.x,p.z); };
    const allMounted = () => [...source.cells.keys()].every(key => city.chunks.get(key)?.group.parent===graphics.scene);
    const away = {x:center.x+CONFIG.CHUNK*20,z:center.z+CONFIG.CHUNK*20};
    const counters = { surfaces:0, triangles:0, padding:0, seamSamples:0, terrainSamples:0, gradedSamples:0, ownerAssets:0, visibleRefs:0, discardedInFlight:0, activeDisposed:0, traversalDisposed:0, resetDisposed:0 };
    const realNow = Object.getOwnPropertyDescriptor(performance,'now');
    let fast = 0;
    Object.defineProperty(performance,'now',{ configurable:true,value:()=>fast+=10 });
    try {
      for(let i=0;i<45 && !tracked.seenBatches.size;i++) tick(center,1);
    } finally {
      if (realNow) Object.defineProperty(performance,'now',realNow); else Reflect.deleteProperty(performance,'now');
    }
    assert(city.chunks.size===0 && tracked.seenBatches.size>0,`Could not suspend assembly (${city.chunks.size}/${tracked.seenBatches.size})`);
    const partial = [...tracked.seenBatches];
    tick(away,3);
    assert(city.chunks.size===0,'Cancelled in-flight chunks must never mount');
    for (const batch of partial) assert(tracked.count.get(batch)===1,'Partial batch was not disposed exactly once');
    counters.discardedInFlight=partial.length;
    const firstUpdates = pump(center,allMounted);
    tick(center);
    const first = [...city.chunks].sort(([a],[b])=>a.localeCompare(b));
    assert(first.length===source.cells.size,'Preview mounted non-district chunks');
    const baseline = first.map(([key,ch])=>[key,ch.ownedBatches.map(meshSignature)]);
    const owners = new Map<string,string>();
    const terrains = new Map<string,Triangle[]>();
    for (const [key,ch] of first) {
      const slice = source.inspect(ch.cx, ch.cy);
      assert(slice,`Missing source metadata ${key}`);
      const published = ch.group.userData['organic'];
      assert(published && JSON.stringify(published)===JSON.stringify(slice),`Mounted metadata mismatch ${key}`);
      assert(!ch.group.children.some(node=>node instanceof THREE.Mesh && node.geometry===graphics.geo['roadPlane']),`Legacy plane leaked to ${key}`);
      const logicalRefs = sliceOrganicDistrictParcels(parcels,{i:ch.cx,j:ch.cy}).references;
      assert(slice.ownedAssetIds.length===logicalRefs.filter(r=>r.owned).length, `Object ownership count drift ${key}`);
      for (const id of slice.ownedAssetIds) { assert(!owners.has(id),`Duplicate asset ${id}`);owners.set(id,key); }
      const pieces = slice.surfaces;
      assert(Math.abs(pieces.reduce((measure,s)=>measure+coverage(s.bounds),0)-coverage(slice.bounds))<EPS,'Logical partition area mismatch');
      const mesh = mountedTerrain(ch,graphics);
      assert(mesh.length>0,`No mounted terrain triangles in ${key}`);
      const meshArea=mesh.reduce((sum,triangle)=>sum-projected(triangle)/2,0);
      assert(Math.abs(meshArea-coverage(slice.bounds))<0.035,`Actual terrain area mismatch ${key}: ${meshArea}`);
      terrains.set(key,mesh);
      counters.triangles+=mesh.length;
      for(let i=0;i<pieces.length;i++) {
        const piece=pieces[i];
        assert(Math.abs(overlap(piece.bounds,slice.bounds)-coverage(piece.bounds))<EPS,`Fragment escapes ${key}`);
        for(let j=i+1;j<pieces.length;j++) assert(overlap(piece.bounds,pieces[j].bounds)<1e-6,`Overlapping support ${piece.kind}/${pieces[j].kind}`);
        counters.surfaces++;
        if(piece.kind==='base') counters.padding++;
        for(const [u,v] of [[0.381966,0.271828],[0.213456,0.894513],[0.740631,0.864211]]) {
          const p=sample(piece.bounds,u,v);
          grounded(mesh,p,height(piece,p),`${key}:${piece.kind}`);
          counters.terrainSamples++;
          if(piece.grade) counters.gradedSamples++;
        }
      }
    }
    for (const [key,ch] of first) {
      const slice=source.inspect(ch.cx,ch.cy)!;
      for(const [dx,dz] of [[1,0],[0,1]]) {
        const peerKey=cellKey(ch.cx+dx,ch.cy+dz), peer=source.inspect(ch.cx+dx,ch.cy+dz);
        if(!peer || !terrains.has(peerKey)) continue;
        const axis=dx?'x':'z';
        for(let u=0;u<43;u++) {
          const lateral=(u+0.29487)*CONFIG.CHUNK/43;
          const near=dx?{x:slice.bounds.maxX-0.0002,z:slice.bounds.minZ+lateral}:{x:slice.bounds.minX+lateral,z:slice.bounds.maxZ-0.0002};
          const far={...near,[axis]:near[axis]+0.0004};
          const a=slice.surfaces.find(s=>inside(near,s.bounds)),b=peer.surfaces.find(s=>inside(far,s.bounds));
          assert(a&&b,`Logical seam gap ${key}/${peerKey}`);
          grounded(terrains.get(key)!,near,height(a,near),`left seam ${key}:${axis}`);
          grounded(terrains.get(peerKey)!,far,height(b,far),`right seam ${peerKey}:${axis}`);
          if(a.id===b.id) assert(Math.abs(height(a,near)-height(b,far))<0.0001,`Surface discontinuity across seam ${a.id}`);
          counters.seamSamples+=2;
        }
      }
    }
    for(const parcel of parcels.parcels) assert(owners.has(parcel.placement.id),'Planned asset does not mount');
    counters.ownerAssets=owners.size;
    for(const [ref,ch] of first) {
      const slice=source.inspect(ch.cx,ch.cy)!;
      for(const id of slice.referencedAssetIds.filter((id:string)=>owners.get(id)!==ref)) {
        const owner=first.find(([candidate])=>candidate===owners.get(id))![1];
        const deltaX=ch.cx-owner.cx, deltaZ=ch.cy-owner.cy;
        const edgeFocus={x:(ch.cx+Math.sign(deltaX)*2)*CONFIG.CHUNK,z:(ch.cy+Math.sign(deltaZ)*2)*CONFIG.CHUNK};
        tick(edgeFocus,30);
        assert(city.chunks.get(ref)?.group.visible,`Reference ${ref} should remain visible`);
        assert(city.chunks.get(owners.get(id)!)?.group.visible,`Visible ref ${ref} lost off-window owner for ${id}`);
        counters.visibleRefs++;
      }
    }
    const resources = (chunks: readonly (readonly [string, Chunk])[]) => chunks.flatMap(([,ch])=>[...ch.ownedGeos,...ch.ownedBatches,...ch.ownedBatches.map(batch=>batch.geometry)]);
    const firstOwned = resources(first);
    tick(away,100);
    assert(city.chunks.size===0 && first.every(([,ch])=>!ch.group.parent),'Traverse-away did not detach');
    const traversalDisposals=firstOwned.filter(r=>tracked.count.get(r)===1).length;
    assert(traversalDisposals===firstOwned.length,`Ordinary eviction disposed ${traversalDisposals}/${firstOwned.length}`);
    counters.traversalDisposed=traversalDisposals;
    const rebuiltUpdates=pump(center,allMounted);
    tick(center);
    const rebuilt=[...city.chunks].sort(([a],[b])=>a.localeCompare(b));
    assert(rebuilt.every(([key,ch])=>ch!==first.find(([firstKey])=>firstKey===key)?.[1]),'Eviction reattached stale chunk instances');
    assert(JSON.stringify(rebuilt.map(([key,ch])=>[key,ch.ownedBatches.map(meshSignature)]))===JSON.stringify(baseline),'Rebuilt batch fingerprint differs');
    const rebuiltOwned=resources(rebuilt);
    state.forceRebuild.update(value=>value+1);
    tick(away);
    counters.resetDisposed=rebuiltOwned.filter(r=>tracked.count.get(r)===1).length;
    assert(city.chunks.size===0 && counters.resetDisposed===rebuiltOwned.length,'Force rebuild leaked active chunk resources');
    const refreshUpdates=pump(center,allMounted);
    tick(center);
    const refreshed=[...city.chunks].sort(([a],[b])=>a.localeCompare(b));
    assert(JSON.stringify(refreshed.map(([key,ch])=>[key,ch.ownedBatches.map(meshSignature)]))===JSON.stringify(baseline),'Force rebuild fingerprint differs');
    const shared = graphics.geo['box'];
    assert(!tracked.count.has(shared) && !tracked.count.has(graphics.geo['roadPlane']),'A shared kit geometry was disposed');
    const nativeLampHeads = refreshed.reduce((sum,[,ch])=>sum+(ch.streetLightSources?.length??0),0);
    assert(nativeLampHeads>=1,'Native lamp heads missing from actual station lights');
    graphics.updateSky(11,center.x,center.z,city.chunks);
    city.setNight(false);
    const dayNightBatches=refreshed.reduce((sum,[,ch])=>sum+ch.nightMeshes.filter(mesh=>mesh.visible).length,0);
    city.setNight(true);
    graphics.updateSky(22,center.x,center.z,city.chunks);
    const nightNightBatches=refreshed.reduce((sum,[,ch])=>sum+ch.nightMeshes.filter(mesh=>mesh.visible).length,0);
    assert(dayNightBatches===0&&nightNightBatches>0,'Actual night batch state unchanged');
    graphics.updateSky(11,center.x,center.z,city.chunks); city.setNight(false);
    for(let i=0;i<120;i++) graphics.updateCamera(1/60,center.x,center.z,0,0,false);
    graphics.render();
    return {signed,counters,firstUpdates,rebuiltUpdates,refreshUpdates,seed:district.descriptor.recipe.seed,keys:rebuilt.map(([key])=>key),rawBatchDigest:hashBytes(new TextEncoder().encode(JSON.stringify(baseline))),dayNightBatches,nightNightBatches,nativeLampHeads,noGame:!state.isGameStarted(),services:city.services.length,busStops:city.busStops.length,landmarks:city.landmarks.length};
  } finally { tracked.restore(); }
}
Object.assign(window,{independentResult:assess()});
