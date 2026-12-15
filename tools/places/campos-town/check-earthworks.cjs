const assert = require('node:assert/strict');

module.exports = function checkEarthworks(world, tile, ground, seams) {
  const { pack } = world;
  const { geometry } = ground.mesh;
  const pos = geometry.attributes.position;
  const cols = 480 / 4 + 1, rows = 360 / 4 + 1;
  const base = cols * rows;
  assert(pos.count >= base);
  if (!world.water.near(tile.minX,tile.minZ,true)) assert.equal(pos.count,base);
  let boundary = 0;
  for (const key of ['soilExposure','rockExposure']) {
    assert(geometry.attributes[key].array.every(Number.isFinite), 'Invalid terrain shading');
  }
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    assert(Number.isFinite(pos.getY(i)));
    if (i % cols !== cols-1 && i+cols < base) {
      const rise = Math.hypot(pos.getY(i+1)-pos.getY(i),pos.getY(i+cols)-pos.getY(i));
      if (rise > 8 && pack.clearance(x,z) > 1) {
        const h = pack.naturalHeight(tile,x,z);
        const natural = Math.hypot(pack.naturalHeight(tile,x+4,z)-h,pack.naturalHeight(tile,x,z+4)-h);
        assert(rise <= natural+1, 'Artificial cliff beside street at ' + [x,z]);
      }
    }
    if (i >= base) assert(Math.abs(ground.floor(x,z)-pos.getY(i)) < 1e-5, 'Incorrect bank height');
    if (x !== tile.minX && x !== tile.minX+480 && z !== tile.minZ && z !== tile.minZ+360) continue;
    boundary++;
    const id = x + ',' + z;
    if (seams.has(id)) assert.equal(seams.get(id),pos.getY(i), 'Rendered terrain seam at ' + id);
    else seams.set(id, pos.getY(i));
  }
  assert.equal(geometry.index.count, 3*(2*pos.count-boundary-2), 'Incomplete terrain triangulation');
  if (tile.i === 1 && tile.j === -3) {
    // Measure across the entire Treze de Maio / Arara block, including its interior.
    const lowRoad = Math.min(ground.floor(440,-1125), ground.floor(440,-1040));
    for (let z = -1125; z <= -1040; z++) {
      assert(lowRoad - ground.floor(440,z) < 4, 'Sunken block near Rua Arara at ' + [440,z]);
    }
  }
  if (tile.i === 7 && tile.j === -9) {
    for (let z = -3290; z <= -3270; z += 2) {
      for (let x = 3375; x <= 3400; x += 2) {
        assert(ground.floor(x,z) > -7, "Sunken block by the vault at " + [x,z]);
      }
    }
    assert.equal(pack.degree.get(2376447823), 2, "Redundant slip off Roberto Jeffery");
    assert(tile.terraces.some(([x,,z]) => Math.hypot(x/100-3401,z/100+3152) < 15));
  }
  for (const [x,y,z,way,dx,dz] of tile.terraces ?? []) {
    assert(pack.manifest.roads[way]);
    assert(Math.abs(Math.hypot(dx,dz)-1000) < 1);
    assert(pack.onTerrace(x/100,z/100));
    assert(pack.clearance(x/100,z/100) > 14);
    for (let i = 0; i < 8; i++) {
      const u = x/100 + 3*Math.cos(i*Math.PI/4), v = z/100 + 3*Math.sin(i*Math.PI/4);
      assert(Math.abs(ground.floor(u,v)-y/100)<.025,'Uneven terrace at ' + [u,v]);
    }
  }
};
