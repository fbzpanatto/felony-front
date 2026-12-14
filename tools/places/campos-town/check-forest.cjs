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
      export * from './src/app/services/places/campos-town/town-world';
      export * from './src/app/services/places/campos-town/town-ground';
      export * from './src/app/services/places/campos-town/town-pack';
      export * from './src/app/services/places/real-road/road-landscape';
      export { MeshStandardMaterial } from 'three';
    `,
    resolveDir: path.resolve(__dirname, '../../..'),
  },
  bundle: true, platform: 'node', outfile,
});
const { townGround, townForest, roadLandscape, TownPack, TownWorld, MeshStandardMaterial } = require(outfile);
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

let before = 0, after = 0, calls = 0, oldCalls = 0;
for (const tile of tiles) {
  const { i, j } = tile;
  const tree = townForest(tile, manifest.transform.altitudeOffsetM, blend);
  const steps = townGround(world, tile);
  let step = steps.next();
  while (!step.done) step = steps.next();
  const { floor, mesh } = step.value;
  const allow = (x,z) => pack.clearance(x,z) >= 15;
  for (const ix of [2*i-1,2*i]) for (const iz of [2*j-1,2*j]) {
    const options = [route, {ix,iz,sizeX:240,sizeZ:180}, floor, [], materials, undefined, allow];
    const current = cost(roadLandscape(...options));
    const next = cost(roadLandscape(...options,tree));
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
console.log({before,after,oldCalls,calls});
