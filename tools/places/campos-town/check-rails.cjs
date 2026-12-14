const assert = require('node:assert/strict');
const checkLinks = require('./check-links.cjs');

module.exports = function checkRails(pack, tiles, summit, townRoad, TownBarriers) {
  const joints = new Set();
  let spans = 0;
  for (const tile of tiles) {
    const barriers = new TownBarriers();
    const steps = townRoad(pack, tile, barriers, summit);
    let result = steps.next();
    while (!result.done) result = steps.next();
    const road = result.value;
    checkLinks(pack, tile, barriers);
    for (const i of road.spans) {
      const a = road.sections[i], b = road.sections[i + 1];
      spans++;
      for (const side of [-1,1]) {
        if (road.skipEdge(a,side)) continue;
        for (const section of [a,b]) {
          const offset = side * (section.radius + .7);
          const x = section.p.x + section.tz * offset, z = section.p.z - section.tx * offset;
          assert(pack.clearance(x,z) >= .049, 'Rail on pavement at ' + [x,z]);
        }
      }
    }
    for (const span of pack.spans(tile)) {
      for (const id of [span.a,span.b]) {
        if (id >= 0 || joints.has(id)) continue;
        const [first, second] = pack.connections.get(id);
        const y1 = id === first.a ? first.y : first.y + first.dy;
        const y2 = id === second.a ? second.y : second.y + second.dy;
        assert(Math.abs(y1 - y2) < 1e-6, 'Uneven road join ' + id);
        joints.add(id);
      }
    }
  }
  console.log('Checked pavement spans', spans);
};
