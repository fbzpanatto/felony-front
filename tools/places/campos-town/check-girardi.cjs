const assert = require('node:assert/strict');

module.exports = function checkGirardi(world, tile, ground, { walk, walkPoint, CAMPOS_TOP }) {
  for (const span of walk) {
    if (span.a.x < tile.minX || span.a.x >= tile.minX+480) continue;
    for (let i=0; i<=80; i++) {
      for (const offset of [-.49,0,.49]) {
        const {x,y,z} = walkPoint(span,i/80,offset*span.width);
        if (Math.round(x/480) !== tile.i) continue;
        assert(world.pack.clearance(x,z,6) > 1, 'Walkway enters the carriageway at ' + [x,z]);
        assert(y > ground.floor(x,z), 'Buried walkway at ' + [x,z]);
        const height = world.groundY(x+CAMPOS_TOP.x,z+CAMPOS_TOP.z);
        assert(Math.abs(height-y-CAMPOS_TOP.y) < .15, 'Unsupported walkway at ' + [x,z]);
      }
    }
  }
  const reaches = new Set();
  for (const cell of world.water.cells.values()) for (const reach of cell.reaches) {
    if (reach.park && reach.a.x >= 1600) reaches.add(reach);
  }
  assert(reaches.size, 'Missing Girardi creek');
  for (const {a,b} of reaches) {
    assert(b.level <= a.level);
    for (let k=0; k<20; k++) {
      const x = a.x+(b.x-a.x)*k/20, z = a.z+(b.z-a.z)*k/20;
      if (Math.round(x/480) !== tile.i || Math.round(z/360) !== tile.j) continue;
      assert(world.water.sample(x,z).level-ground.floor(x,z) > .1, 'Dry creek at ' + [x,z]);
    }
  }
};
