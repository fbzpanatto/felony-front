const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function loadModel(T, type, folder) {
  const data = fs.readFileSync(path.resolve(__dirname, '../../../public/assets', folder, type + '.glb'));
  const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)));
  assert.equal(gltf.meshes.length, 1);
  assert.equal(gltf.meshes[0].primitives.length, 1);
  assert.equal(gltf.materials.length, 1);
  const primitive = gltf.meshes[0].primitives[0];
  if (folder.startsWith('buildings/') || [
    'cabana-triangular', 'capela-da-serra', 'chocolateria', 'estacao-da-vila',
    'casa-araucaria', 'casa-hortensias', 'residencial-mantiqueira', 'residencial-pinhal',
  ].includes(type)) {
    assert(gltf.accessors[primitive.indices].count <= 3 * 3000, 'Triangle budget exceeded for ' + type);
    assert.equal(gltf.images.length, 1);
  }
  const pos = gltf.accessors[primitive.attributes.POSITION];
  assert.equal(pos.min[1], 0);
  const geometry = new T.BoxGeometry(...pos.max.map((v,k) => v - pos.min[k]));
  geometry.translate(0, pos.max[1]/2, 0);
  geometry.computeBoundingSphere();
  return new T.Mesh(geometry, new T.MeshStandardMaterial());
}

module.exports = function houseChecks({ THREE: T, TownAccess, TownBarriers, parkingPlan, furniturePlan, townHouses, buildings, urbanBuildings, houseLevel, ChunkViewCull, STATIC_SHADOW }, pack) {
  const models = new Map(Object.keys(buildings).map(type => {
    const folders = type in urbanBuildings ? ['buildings/urban','buildings/urban/lod1','buildings/urban/lod2'] : ['places/campos-town/houses'];
    return [type, folders.map(folder => loadModel(T, type, folder))];
  }));
  const upper = 'casa-de-encosta-superior';
  const hillside = 'casa-de-encosta';
  models.set(upper, ['buildings/urban','buildings/urban/lod1','buildings/urban/lod2'].map(folder => loadModel(T, upper, folder)));
  const heights = new Set(), paints = new Set(), finishes = new Set();
  let level = -1;
  for (const [distance, expected] of [[20,0],[39,0],[43,1],[39,1],[81,2],[76,2],[71,1],[35,0]]) {
    level = houseLevel(distance ** 2, level);
    assert.equal(level, expected);
  }
  const counts = {}, floors = new Map(), seamPoints = [];
  const matrix = new T.Matrix4();
  const point = (u, v) => new T.Vector3(u, 0, v).applyMatrix4(matrix);
  let parked = 0;
  const lots = [], connections = [], normal = new T.Vector2();
  function check(tile, floor, streets, barriers) {
    floors.set(tile, floor);
    const root = new T.Group(), walls = new TownBarriers();
    const access = new TownAccess(tile, floor);
    if (tile.i === 9 && tile.j === -10) {
      for (const z of [-3598,-3597,-3596]) {
        for (let x = 4242; x <= 4249; x += .1) {
          assert.equal(barriers.push(x,z,.5,normal,'foot'),0,'Blocked Capivari entrance');
          if (Math.abs(x-4246.5)<.3) assert.equal(streets.parapet(x,z),0,'Parapet across the park path');
        }
      }
      assert(streets.parapet(4246.4,-3602) > .8, 'Missing bridge protection');
    }
    const local = townHouses(root, pack, tile, models, walls, floor, undefined, access);
    lots.push(...local);
    const furnitureSites = furniturePlan(pack,tile,local);
    for (const { x,z,lot } of parkingPlan(pack,tile,local,furnitureSites,floor)) {
      const { fx,fz } = lot;
      for (const u of [-1,0,1]) for (const v of [-2.1,0,2.1]) {
        const a = x+fz*u+fx*v, b = z-fx*u+fz*v;
        assert(pack.clearance(a,b,10,true) > 3.5, 'Parking on pavement at '+[a,b]);
        assert(!walls.push(a,b,.25,normal,'foot'), 'Parking inside structure at '+[a,b]);
      }
      parked++;
    }
    for (const i of streets.spans) for (const side of [-1,1]) {
      if (streets.skipEdge(streets.sections[i], side)) continue;
      for (const s of [streets.sections[i], streets.sections[i+1]]) {
        const weight = access.weight(s,side);
        if (!weight) continue;
        const offset = side*(s.radius+.7);
        const x = s.p.x+s.tz*offset, z = s.p.z-s.tx*offset;
        if (streets.parapet(x,z)) continue;
        assert(barriers.push(x,z,.25,normal) > 0, 'Open curb at ' + [x,z]);
        if (weight > .99) connections.push([x,z]);
      }
    }
    if (!tile.terraces?.length) return;
    const casters = root.children.filter(mesh => mesh.castShadow);
    assert.equal(casters.length, 1);
    const [caster] = casters;
    assert(!caster.isInstancedMesh && !caster.material.visible);
    const positions = caster.geometry.getAttribute('position');
    assert(positions.count > 0 && positions.count <= tile.terraces.length * 68 * 3);
    assert(positions.array.every(Number.isFinite));
    root.remove(caster);
    caster.geometry.dispose();
    const urban = [];
    const bases = new Map();
    const types = new Set(), sites = new Set(tile.terraces.map(([x,,z]) => x + ',' + z));
    for (const mesh of root.children) {
      if (mesh.name.includes(' · LOD')) continue;
      const type = mesh.name.slice('Campos · '.length);
      const model = models.get(type)[0];
      assert(model && !types.has(type));
      types.add(type);
      counts[type] = (counts[type] ?? 0) + mesh.count;
      assert(mesh.isInstancedMesh && !mesh.castShadow);
      assert.equal(mesh.geometry, model.geometry);
      assert.equal(mesh.material, model.material);
      const { half, front, back } = buildings[type === upper ? hillside : type];
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        const center = point(0,0);
        if (type === hillside || type === upper) {
          const key = Math.round(center.x*100) + ',' + Math.round(center.z*100);
          const color = new T.Color();
          mesh.getColorAt(i, color);
          finishes.add(Math.floor(color.r));
          paints.add(color.g);
          if (type === upper) {
            const base = bases.get(key);
            assert(base, 'Missing hillside foundation');
            assert(Math.abs(center.y - base.y - base.count * base.height) < .0001, 'Detached upper storey');
            base.count++;
            continue;
          }
          bases.set(key, { y: center.y, height: .475 * matrix.elements[5], count: 1 });
        }
        assert(sites.delete(Math.round(center.x*100) + ',' + Math.round(center.z*100)));
        if (type in urbanBuildings) urban.push({ type, center: center.clone() });
        const axis = new T.Vector3().setFromMatrixColumn(matrix, 2).normalize();
        const street = center.addScaledVector(axis, 23);
        assert(pack.clearance(street.x, street.z) <= 0, 'Facade must face the street');
        for (const [u,v] of [[0,front],[0,-back],[half,0],[-half,0]]) {
          const p = point(u,v);
          assert(walls.push(p.x,p.z,1,new T.Vector2()) > 0);
        }
        const corners = [[-half,-back],[half,-back],[half,front],[-half,front]];
        corners.forEach(([a,b], index) => {
          const [c,d] = corners[(index+1)%4];
          for (let j = 0; j < 80; j++) {
            const p = point(a+(c-a)*j/80, b+(d-b)*j/80);
            const owner = pack.tile(Math.round(p.x/480),Math.round(p.z/360));
            if (owner === tile) checkDepth(p, floor);
            else seamPoints.push([p,owner]);
            assert(pack.clearance(p.x,p.z) > 5);
          }
        });
      }
    }
    for (const base of bases.values()) heights.add(base.count);
    assert.equal(sites.size, 0);
    const scene = new T.Scene(), cull = new ChunkViewCull();
    const camera = new T.OrthographicCamera(-50, 50, 50, -50, .1, 1000);
    const focus = point(0,0);
    camera.position.copy(focus).add(new T.Vector3(42,50,42));
    camera.lookAt(focus);
    root.userData[STATIC_SHADOW] = true;
    scene.add(root);
    cull.hide(scene, camera, focus);
    assert(root.children.some(mesh => mesh.visible && mesh.count > 0));
    cull.show();
    cull.hide(scene, camera, focus.addScalar(1000));
    assert(root.children.every(mesh => !mesh.visible && mesh.count === 0));
    cull.show();
    for (const { type, center } of urban) {
      camera.position.copy(center).add(new T.Vector3(42,50,42));
      camera.lookAt(center);
      for (const [distance, level] of [[0,0],[58,1],[110,2],[0,0]]) {
        cull.hide(scene, camera, center.clone().add(new T.Vector3(distance,0,0)));
        const visible = [];
        for (const mesh of root.children) {
          if (!mesh.visible || !models.get(type).some(model => model.geometry === mesh.geometry)) continue;
          for (let i = 0; i < mesh.count; i++) {
            mesh.getMatrixAt(i, matrix);
            if (point(0,0).distanceTo(center) < .01) visible.push(mesh.geometry);
          }
        }
        assert.equal(visible.length, 1, 'Duplicate or missing instance of ' + type);
        assert.equal(visible[0], models.get(type)[level].geometry, 'Unexpected LOD for ' + type);
        cull.show();
      }
    }
    for (const mesh of root.children) mesh.dispose();
  }
  function checkDepth({ x, y, z }, floor) {
    const depth = floor(x,z) - y;
    assert(depth >= 0 && depth < .3, 'Exposed or buried foundation at ' + [x,z]);
  }
  check.finish = () => {
    for (const {x,z,fx,fz} of lots) {
      assert(connections.some(([u,v]) => Math.abs((u-x)*fz-(v-z)*fx) < 1.5 &&
        Math.abs((u-x)*fx+(v-z)*fz-16) < 5), 'Disconnected frontage at ' + [x,z]);
    }
    for (const [point,owner] of seamPoints) checkDepth(point, floors.get(owner));
    for (const type of models.keys()) assert(counts[type] > 0, 'Missing ' + type);
    assert.deepEqual(heights, new Set([1,2,3]));
    assert.deepEqual(finishes, new Set([0,1,2]));
    assert(paints.size >= 6);
    assert.equal(counts['capela-da-serra'], 1);
    assert.equal(counts['estacao-da-vila'], 1);
    assert(parked > 0);
    console.log('Off-street parking', parked);
    console.log('Campos buildings', counts);
  };
  return check;
};
