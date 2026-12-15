const assert = require('node:assert/strict');
const path = require('node:path');
const { buildSync } = require('esbuild');
const outfile = path.join(__dirname, 'out/forest.cjs');
require('node:fs').mkdirSync(path.dirname(outfile), { recursive: true });
buildSync({
  stdin: {
    contents: `
      import './src/app/services/challenges/mountain/campos-fixture';
      export * from './src/app/services/places/campos-town/town-forest';
      export * from './src/app/services/places/campos-town/town-verge';
      export * from './src/app/services/places/campos-town/town-world';
      export * from './src/app/services/places/campos-town/town-ground';
      export * from './src/app/services/places/campos-town/town-pack';
      export * from './src/app/services/places/real-road/road-landscape';
      export * from './src/app/services/places/campos-town/forest-planting';
      export * from './src/app/services/places/campos-town/forest-sector';
      export * from './src/app/services/places/campos-town/forest-frame';
      export * from './src/app/services/graphics/mountain-camera';
      export * from './src/app/services/graphics/chunk-view-cull';
      export * from './src/app/services/graphics/shadow-cache';
      export { Group, SphereGeometry, MeshDepthMaterial, MeshStandardMaterial, Scene, OrthographicCamera, PerspectiveCamera, BufferGeometry, PlaneGeometry } from 'three';
    `,
    resolveDir: path.resolve(__dirname, '../../..'),
  },
  bundle: true, platform: 'node', outfile,
});
const { townGround, townForest, townVerge, roadLandscape, TownPack, TownWorld, MeshStandardMaterial } = require(outfile);
const {ForestPlanting,forestSector,ChunkViewCull,STATIC_SHADOW,Scene,OrthographicCamera,BufferGeometry,PlaneGeometry}=require(outfile);
const fs=require('node:fs');
const assets={
  models:['araucaria','pinheiro','copa-larga','rocha-granitica','samambaia','conjunto-rochas','capim-serrano'].map(name=>{
    const data=fs.readFileSync(path.resolve(__dirname,'../../../public/assets/places/campos-town/forest',name+'.glb'));
    const gltf=JSON.parse(data.subarray(20,20+data.readUInt32LE(12)));
    const geometry=new BufferGeometry();
    geometry.setIndex(new Array(gltf.accessors[gltf.meshes[0].primitives[0].indices].count).fill(0));
    return {geometry,material:new MeshStandardMaterial()};
  }),
  quad:new PlaneGeometry(), material:new MeshStandardMaterial()
};
require('./impostors/check-transition.cjs')(require(outfile),assets);
require('./impostors/check-ground.cjs')(require(outfile),assets);
require('./impostors/check-streaming.cjs')(require(outfile),assets);
const scene=new Scene(), cull=new ChunkViewCull();
const camera=new OrthographicCamera(-160,160,160,-160,-300,2000);
let original=0, denser=0;
const root = path.resolve(__dirname, '../../../public/assets/places/campos-town/v1');
const manifest = require(path.join(root, 'manifest.json'));
const tiles = manifest.tiles.map(({ i,j }) => require(path.join(root, `t_${i}_${j}.json`)));
const pack = new TownPack(manifest, tiles);
const world = new TownWorld(pack);
const { route, blend } = world;
const materials = {};
for (const name of ['pilotBark', 'pilotLeaf0', 'pilotLeaf1', 'pilotLeaf2', 'pilotLeaf3']) materials[name] = new MeshStandardMaterial();

function cost(group) {
  let triangles = 0, calls = 0;
  for (const mesh of group.children) {
    const geometry = mesh.geometry;
    const count = geometry.index?.count ?? geometry.attributes.position.count;
    if (!count) continue;
    assert(geometry.attributes.position.array.every(Number.isFinite), 'Invalid vegetation or shadow vertices');
    if (mesh.isInstancedMesh) assert(mesh.instanceMatrix.array.every(Number.isFinite));
    triangles += count / 3 * (mesh.count ?? 1);
    calls++;
    if (mesh.isInstancedMesh) {
      assert(!mesh.castShadow);
      mesh.dispose();
    } else geometry.dispose();
  }
  return { triangles, calls };
}

let before = 0, after = 0, calls = 0, oldCalls = 0, sectors = 0;
const moved = { shrub: 0, rock: 0, sapling: 0 };
for (const tile of tiles) {
  const { i, j } = tile;
  const tree = townForest(tile, manifest.transform.altitudeOffsetM, blend);
  const steps = townGround(world, tile);
  let step = steps.next();
  while (!step.done) step = steps.next();
  const { floor, mesh } = step.value;
  const allow = (x,z,setback = 15) => pack.clearance(x,z,setback) >= setback && !pack.onTerrace(x,z);
  const verge = townVerge(pack, tile, allow, floor);
  for (const ix of [2*i-1,2*i]) for (const iz of [2*j-1,2*j]) {
    const rect = {ix,iz,sizeX:240,sizeZ:180};
    const options = [route, rect, floor, [], materials, undefined, allow];
    const current = cost(roadLandscape(...options));
    const baseline = cost(roadLandscape(...options,tree));
    const relocate = verge(rect);
    const next = cost(roadLandscape(...options,tree,(x,z,kind) => {
      const site = relocate(x,z,kind);
      if (!site) return;
      assert.equal(site.y, floor(site.x,site.z));
      assert(allow(site.x, site.z, kind === 'sapling' ? 11.5 : 4.8), 'Plant inside road or terrace');
      assert.equal(Math.floor(site.x / rect.sizeX), ix);
      assert.equal(Math.floor(site.z / rect.sizeZ), iz);
      moved[kind]++;
      return site;
    }));
    const planting=new ForestPlanting();
    const forest=townForest(tile,manifest.transform.altitudeOffsetM,blend,planting);
    const group=roadLandscape(...options,forest,verge(rect),planting);
    const initial=planting.trees.length;
    original+=initial;
    planting.thicken(rect,allow,floor);
    denser+=planting.trees.length;
    for(const t of planting.trees.slice(initial)){
      assert(allow(t.base.x,t.base.z,19));
      assert(t.height>0 && Number.isFinite(t.base.y));
    }
    const batches=forestSector(group,group,planting,assets);
    group.userData[STATIC_SHADOW]=true;
    scene.add(group);
    scene.updateMatrixWorld();
    const cx=(ix+.5)*240, cz=(iz+.5)*180;
    camera.position.set(cx,floor(cx,cz)+78,cz);
    camera.lookAt(cx,floor(cx,cz),cz);
    cull.hide(scene,camera,camera.position.clone().setY(floor(cx,cz)));
    cull.show();
    let triangles=0,draws=0;
    for(const m of group.children){
      if(m.isInstancedMesh) {
        assert(!m.castShadow);
        assert(!Object.values(materials).includes(m.material),'Legacy plant batch in Campos');
        assert.notEqual(m.geometry.type,'DodecahedronGeometry');
        assert(m.count<=m.instanceMatrix.count);
        assert(m.instanceMatrix.array.every(Number.isFinite));
        m.dispose();
      }
      if(!m.visible)continue;
      const size=m.geometry.index?.count ?? m.geometry.attributes.position.count;
      if(!size)continue;
      triangles+=size/3*(m.count??1);
      draws++;
      if(!m.isInstancedMesh)m.geometry.dispose();
    }
    assert(triangles<=baseline.triangles && draws<=baseline.calls,'Forest budget exceeded at '+[ix,iz]);
    if(initial)assert(batches && (batches.far.count || batches.near.some(m=>m.count)));
    scene.remove(group);
    assert.deepEqual(next,baseline,'Changed Campos vegetation budget at ' + [ix,iz]);
    sectors++;
    assert(next.triangles <= current.triangles, 'Extra triangles at ' + [ix,iz]);
    assert(next.calls <= current.calls, 'Extra draw calls at ' + [ix,iz]);
    before += current.triangles;
    after += next.triangles;
    oldCalls += current.calls;
    calls += next.calls;
  }
  mesh.geometry.dispose();
}
assert(after < before);
assert(Object.values(moved).every(count => count > 0));
assert(denser>original);
console.log({original,denser,before,after,oldCalls,calls,moved,sectors});
