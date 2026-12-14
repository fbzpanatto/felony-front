const assert = require('node:assert/strict');

function finish(steps) {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

module.exports = function checkGround(world, tiles, townGround, roadTerrain) {
  const { route, pack } = world;
  const directions = [[1,0],[-1,0],[0,1],[0,-1]];
  let seams = 0, samples = 0;
  for (const tile of tiles) {
    const {i,j} = tile;
    for (const [di,dj] of directions) {
      if (!world.has(i+di,j+dj) || pack.tile(i+di,j+dj)) continue;
      const city = finish(townGround(world, tile));
      const mountain = finish(roadTerrain(route, { ix:i+di-.5, iz:j+dj-.5, sizeX:480, sizeZ:360 }));
      const boundary = di ? (i+di/2)*480 : (j+dj/2)*360;
      function edge(mesh) {
        const { position, color, soilExposure, rockExposure, uv } = mesh.geometry.attributes;
        const rows = [];
        for (let n = 0; n < position.count; n++) {
          if ((di ? position.getX(n) : position.getZ(n)) !== boundary) continue;
          rows.push([position.getX(n), position.getY(n), position.getZ(n),
            color.getX(n), color.getY(n), color.getZ(n), soilExposure.getX(n),
            rockExposure.getX(n), uv.getX(n), uv.getY(n)]);
        }
        return rows;
      }
      const actual = edge(city.mesh), expected = edge(mountain.mesh);
      assert(actual.length > 1);
      for (const row of actual) assert(row.every(Number.isFinite));
      assert.deepEqual(actual,expected,'Terrain seam at ' + [i,j,di,dj]);
      for (const [x,,z] of actual) {
        assert(Math.abs(city.floor(x,z) - mountain.floor(x,z)) < 1e-6);
      }
      seams++;
      samples += actual.length;
      city.mesh.geometry.dispose();
      mountain.mesh.geometry.dispose();
    }
  }
  assert(seams > 0);
  console.log({seams,samples});
};
