const assert = require('node:assert/strict');
const { Vector2 } = require('three');

module.exports = function checkLinks(pack, tile, barriers) {
  const normal = new Vector2();
  for (const span of pack.spans(tile)) {
    if (!span.road.connector) continue;
    assert(!span.road.oneWay && span.road.lanes === 2);
    assert([2,3].includes(pack.degree.get(span.a)));
    assert([2,3].includes(pack.degree.get(span.b)));
    const count = Math.ceil(1 / Math.sqrt(span.invLengthSq));
    for (const side of [-1,1]) {
      const offset = side * span.laneWidth * .5 * Math.sqrt(span.invLengthSq);
      for (let k = 0; k <= count; k++) {
        const x = span.x + span.dx*k/count + offset*span.dz;
        const z = span.z + span.dz*k/count - offset*span.dx;
        assert.equal(barriers.push(x,z,1.2,normal),0,'Blocked Campos link at ' + [x,z]);
      }
    }
  }
};
