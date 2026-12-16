const assert = require('node:assert/strict');

module.exports = function checkJunctionGrade(world, { TownDeck, TownBarriers, townRoad, pavement, THREE, CAMPOS_TOP }) {
  const { pack } = world;
  for (const [i,j] of [[2,-6],[3,-6],[4,-7],[8,-3],[8,-2],[-4,-1],[-4,-2],[0,0],[0,-1]]) {
    const tile = pack.tile(i,j);
    const steps = townRoad(pack,tile,new TownBarriers(),world.route.sections[1]);
    let result = steps.next();
    while (!result.done) result = steps.next();
    const road = result.value, deck = new TownDeck();
    for (const k of road.spans) deck.add(road.sections[k], road.sections[k+1]);
    world.decks.set(tile, deck);
    if (i === 0 && j === 0) {
      const x = -118.28543, z = -146.75652;
      const mesh = pavement(road, road.spans, road.skipEdge, road);
      const ray = new THREE.Raycaster(new THREE.Vector3(x,100,z), new THREE.Vector3(0,-1,0));
      const asphalt = ray.intersectObject(mesh, false)[0].point.y;
      const projected = world.groundY(CAMPOS_TOP.x+x, CAMPOS_TOP.z+z, true) - CAMPOS_TOP.y;
      assert(Math.abs(projected-asphalt) < .001, 'Underglow misses roundabout asphalt ' + [projected,asphalt]);
      mesh.geometry.dispose();
    }
  }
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
  for (const id of [7908017264,4027182036,7908017253,2376447831]) assert.equal(pack.degree.get(id),2);
  assert(!pack.degree.has(4027181435));
  assert(!pack.manifest.roads[772655362]);
  assert(pack.tile(9,-8).terraces.some(s => s[3] === 266704043), 'Lost João Alves house');
  world.decks.clear();
};
