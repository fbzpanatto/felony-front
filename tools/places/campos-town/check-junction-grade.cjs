const assert = require('node:assert/strict');

module.exports = function checkJunctionGrade(world, { TownDeck, TownBarriers, townRoad, townPavementMeshes, drain, Vehicle, THREE, CAMPOS_TOP }) {
  const { pack } = world;
  function mount(tile) {
    const road = drain(townRoad(pack,tile,new TownBarriers(),world.route.sections[1],world.grade));
    const deck = new TownDeck();
    for (const k of road.spans) deck.add(road.sections[k], road.sections[k+1]);
    const meshes = drain(townPavementMeshes(road,deck));
    world.decks.set(tile, deck);
    return meshes;
  }
  for (const [i,j] of [[2,-6],[3,-6],[4,-7],[8,-3],[8,-2],[-4,-1],[-4,-2],[0,0],[0,-1]]) {
    const tile = pack.tile(i,j);
    const meshes = mount(tile);
    if (i === 0 && j === 0) {
      const x = -79, z = -143.5;
      const ray = new THREE.Raycaster(new THREE.Vector3(x,100,z), new THREE.Vector3(0,-1,0));
      const asphalt = (x,z) => {
        ray.ray.origin.set(x,100,z);
        return ray.intersectObjects(meshes,false)[0].point.y;
      };
      const car = new Vehicle('player','delta',0x0088ff);
      for (const angle of [0, Math.PI/2, Math.PI, -Math.PI/2]) {
        const dx = Math.sin(angle), dz = Math.cos(angle);
        const front = asphalt(x,z), rear = asphalt(x-dx*car.wheelbase,z-dz*car.wheelbase);
        car.angle = angle;
        let lastY, lastGrade;
        for (let k = -200; k <= 200; k++) {
          const distance = k*.05 - car.wheelbase/2;
          car.pos.set(CAMPOS_TOP.x+x+dx*distance,CAMPOS_TOP.z+z+dz*distance);
          world.support(car);
          if (k === 0) {
            assert(Math.abs(car.roadY-CAMPOS_TOP.y-(front+rear)/2) < .001, 'Delta misses roundabout asphalt');
            assert(Math.abs(car.roadGrade-(front-rear)/car.wheelbase) < .001, 'Delta grade disagrees with mesh');
          }
          if (lastY !== undefined) {
            assert(Math.abs(car.roadY-lastY) < .01, 'Roundabout height step at ' + [angle,k]);
            assert(Math.abs(car.roadGrade-lastGrade) < .005, 'Roundabout pitch step at ' + [angle,k]);
          }
          lastY = car.roadY;
          lastGrade = car.roadGrade;
        }
      }
      const curb = () => {
        const samples = [];
        const deck = world.decks.get(tile);
        for (const [x,z] of [[-210.02014,-155.79839],[-210.19928,-155.38122],[-210.47388,-154.74168]]) {
          car.pos.set(CAMPOS_TOP.x+x,CAMPOS_TOP.z+z);
          world.support(car);
          const hit = { offset: -Infinity, nx: 0, nz: 0 };
          car.gutterProbe(car.pos.x,car.pos.y,hit);
          assert(Number.isFinite(car.roadY) && Number.isFinite(car.roadGrade));
          samples.push({ pavement: deck.pavementY(x,z), offset: hit.offset, y: car.roadY, grade: car.roadGrade });
        }
        return samples;
      };
      const before = curb();
      assert(Number.isFinite(before[0].pavement));
      assert.equal(before[0].offset,-Infinity);
      assert.equal(before[1].pavement,-Infinity);
      assert(Math.abs(before[1].offset-.35) < .001);
      assert.equal(before[2].offset,-Infinity);
      const original = world.decks.get(tile);
      const level = world.groundY(CAMPOS_TOP.x+x,CAMPOS_TOP.z+z);
      world.decks.delete(tile);
      for (const mesh of meshes) mesh.geometry.dispose();
      assert(Math.abs(world.groundY(CAMPOS_TOP.x+x,CAMPOS_TOP.z+z)-CAMPOS_TOP.y-world.grade.at(x,z)) < 1e-8);
      mount(tile);
      assert.notEqual(world.decks.get(tile),original);
      assert.equal(world.groundY(CAMPOS_TOP.x+x,CAMPOS_TOP.z+z),level);
      assert.deepEqual(curb(),before);
    }
  }
  const seam = pack.tile(0,0).minZ;
  let crossings = 0;
  for (let x = -200; x < 200; x += .5) {
    if (pack.clearance(x,seam) > -1) continue;
    const before = world.groundY(CAMPOS_TOP.x+x, CAMPOS_TOP.z+seam-.025);
    const after = world.groundY(CAMPOS_TOP.x+x, CAMPOS_TOP.z+seam+.025);
    assert(Number.isFinite(before) && Number.isFinite(after) && Math.abs(before-after) < .015, 'Tile seam at ' + x);
    crossings++;
  }
  assert(crossings > 0, 'No driveable seam samples');
  for (const id of [593904382,2377098527,3875769784,3875770141]) {
    const arms = pack.connections.get(id);
    assert.equal(arms.length, 3);
    for (const arm of arms) {
      const forward = arm.a === id;
      const x = CAMPOS_TOP.x + arm.x + (forward ? 0 : arm.dx);
      const z = CAMPOS_TOP.z + arm.z + (forward ? 0 : arm.dz);
      const k = Math.sqrt(arm.invLengthSq) * (forward ? 1 : -1);
      const dx = arm.dx*k, dz = arm.dz*k;
      for (const offset of [-5,-3,0,3,5]) {
        let previous;
        for (let i = 0; i <= 160; i++) {
          const y = world.groundY(x + dx*i/10 + dz*offset, z + dz*i/10 - dx*offset);
          assert(Number.isFinite(y));
          if (previous !== undefined) assert(Math.abs(y-previous) < .02, 'Abrupt deck step at ' + [id,offset,i]);
          previous = y;
        }
      }
    }
  }
  assert.equal(pack.degree.get(9037365111),2);
  assert(!pack.manifest.roads[976608477]);
  assert(pack.clearance(1164,-2081,22) > 4, 'Andrade dogleg remains');
  assert(pack.clearance(4059,-795,20) > -5, 'Tight Baumgart apex');
  assert(pack.clearance(3520,-3429,26) > 20, 'Folded street against its own kerb');
  assert(pack.clearance(3585,-2498,26) > 5, 'Turning loop to nowhere');
  for (const id of [335537356,335713091,2641611444,2735021134]) {
    for (const arm of pack.connections.get(id)) {
      const forward = arm.a === id;
      const k = Math.sqrt(arm.invLengthSq) * (forward ? 1 : -1);
      const dx = arm.dx*k, dz = arm.dz*k;
      const x = arm.x + (forward ? 0 : arm.dx);
      const z = arm.z + (forward ? 0 : arm.dz);
      for (const offset of [-3,0,3]) for (const direction of [-1,1]) {
        let previous, samples = 0;
        for (let i = -40; i <= 240; i++) {
          const px = x + i*.05*dx + offset*dz, pz = z + i*.05*dz - offset*dx;
          if ([-1.35,0,1.35].some(d => pack.clearance(px+d*dx,pz+d*dz) > -1.15)) {
            previous = undefined;
            continue;
          }
          const car = { pos: { x: CAMPOS_TOP.x+px, y: CAMPOS_TOP.z+pz },
            wheelbase: 2.7, angle: Math.atan2(dx*direction,dz*direction) };
          world.support(car);
          assert(Number.isFinite(car.roadY));
          if (previous !== undefined) assert(Math.abs(car.roadY-previous) < .02, 'Support step at ' + [id,offset,i]);
          previous = car.roadY;
          samples++;
        }
        assert(samples > 0, 'No drivable samples at ' + [id,offset]);
      }
    }
  }
  assert.equal(pack.degree.get(2735021134),3);
  assert.equal(pack.degree.get(7913124248),4);
  for (const id of [7908017264,4027182036,2376447831]) assert.equal(pack.degree.get(id),2);
  assert.equal(pack.degree.get(7908017253) ?? 2,2);
  assert(!pack.degree.has(4027181435));
  assert(!pack.manifest.roads[772655362]);
  assert(pack.tile(9,-8).terraces.some(s => s[3] === 266704043), 'Lost João Alves house');
  world.decks.clear();
};
