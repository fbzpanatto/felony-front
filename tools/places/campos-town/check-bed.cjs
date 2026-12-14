const assert = require('node:assert/strict');

function finish(steps) {
  let next = steps.next();
  while (!next.done) next = steps.next();
  return next.value;
}

module.exports = function checkBed(world, tiles, { townGround, townRoad, TownBarriers }) {
  let checked = 0;
  for (const tile of tiles) {
    const streets = finish(townRoad(world.pack, tile, new TownBarriers(), world.route.sections[1]));
    if (!streets.sections.length) continue;
    const ground = finish(townGround(world, tile));
    for (const dx of [-6, 240, 486]) for (const dz of [-6, 180, 366]) {
      assert(Number.isFinite(ground.floor(tile.minX + dx, tile.minZ + dz)), 'Invalid shadow height');
    }
    for (const s of streets.sections) {
      for (const ratio of [-.92, -.5, 0, .5, .92]) {
        const x = s.p.x + ratio * s.tz * s.radius;
        const z = s.p.z - ratio * s.tx * s.radius;
        if (x < tile.minX || x > tile.minX + 480 || z < tile.minZ || z > tile.minZ + 360) continue;
        assert(s.p.y > ground.floor(x,z), 'Terrain intersects pavement at ' + [x,z]);
        checked++;
      }
    }
    ground.mesh.geometry.dispose();
  }
  assert(checked > 0);
  console.log('Pavement clearance samples', checked);
};
