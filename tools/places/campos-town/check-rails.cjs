const assert = require('node:assert/strict');
const checkLinks = require('./check-links.cjs');

module.exports = function checkRails(world, tiles, api) {
  const { pack } = world;
  const { townRoad, TownBarriers, TownDeck } = api;
  const summit = world.route.sections[1];
  const reference = (summit.radius - pack.widths.avenueEdge) * 2 / summit.layout.lanes;
  const normal = new api.THREE.Vector2();
  const paint = new TownBarriers();
  const centres = [];
  const joints = new Set();
  const tips = new Map();
  let spans = 0;
  for (const tile of tiles) {
    const barriers = new TownBarriers();
    const steps = townRoad(pack, tile, barriers, summit);
    let result = steps.next();
    while (!result.done) result = steps.next();
    const road = result.value;
    checkLinks(pack, tile, barriers);
    const avenue = tile.roads.some(row => pack.manifest.capivariAxis.includes(row[0]));
    const deck = avenue ? new TownDeck() : undefined;
    if (deck) world.decks.set(tile, deck);
    world.barriers.set(tile, barriers);
    for (const i of road.spans) {
      const a = road.sections[i], b = road.sections[i + 1];
      const lane = road.laneWidth(a);
      if (lane) {
        assert(Math.abs(lane-reference) < 1e-6, 'Different SP-123 lane width');
        const count = road.laneCount(a);
        for (const s of [a,b]) {
          const inside = s.radius - pack.widths.avenueEdge;
          assert(2*inside + 1e-6 >= reference*count, 'Narrow painted section at ' + s.p.toArray());
          for (let j = 0; j < count; j++) {
            const shift = (j + .5 - count/2) * reference;
            const x = s.p.x + s.tz * shift, z = s.p.z - s.tx * shift;
            assert(!barriers.push(x,z,reference/2,normal), 'Rail inside lane at ' + [x,z]);
            centres.push(x,z);
            if (s === a) centres.push((x + b.p.x + b.tz*shift)/2, (z + b.p.z - b.tx*shift)/2);
          }
        }
      }
      deck?.add(a,b);
      spans++;
      for (const side of [-1,1]) {
        if (road.skipEdge(a,side)) continue;
        const from = road.edgeLine(a,side), to = road.edgeLine(b,side);
        paint.add(from.x, from.z, to.x, to.z);
        const x = a.p.x + a.tz*side*(a.radius+.7), z = a.p.z - a.tx*side*(a.radius+.7);
        const u = b.p.x + b.tz*side*(b.radius+.7), v = b.p.z - b.tx*side*(b.radius+.7);
        const dot = (u-x)*(to.x-from.x) + (v-z)*(to.z-from.z);
        assert(dot >= -1e-6, 'Edge paint folds back at ' + [x,z]);
        if (Math.hypot(u-x,v-z) > .5) {
          const cross = (u-x)*(to.z-from.z) - (v-z)*(to.x-from.x);
          assert(Math.abs(cross) < .2*dot, 'Edge paint diverges from kerb at ' + [x,z]);
        }
        for (const t of [.25,.5,.75]) {
          assert(barriers.push(x+t*(u-x),z+t*(v-z),.02,normal) > 0, 'Missing vehicle barrier at ' + [x,z]);
        }
        for (const section of [a,b]) {
          const offset = side * (section.radius + .7);
          const x = section.p.x + section.tz * offset, z = section.p.z - section.tx * offset;
          const key = [x.toFixed(3), z.toFixed(3), section.p.y.toFixed(3)].join(',');
          const line = section === a ? from : to;
          const other = tips.get(key);
          if (other) {
            assert(Math.hypot(line.x-other.line.x,line.z-other.line.z) < .01, 'Broken edge paint at ' + [x,z]);
            tips.delete(key);
          } else tips.set(key, { x, z, line });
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
  assert.equal(tips.size, 2, 'Unmatched street edges ' + JSON.stringify([...tips.values()].slice(0,10)));
  for (const { x, z } of tips.values()) {
    assert(Math.abs(z) < 1 && Math.abs(x) < 8, 'Loose rail outside the summit portal at ' + [x,z]);
  }
  // Include edge lines from neighboring tiles and corner returns.
  for (let i = 0; i < centres.length; i += 2) {
    const x = centres[i], z = centres[i+1];
    assert(!paint.push(x,z,reference/2,normal), 'Paint crosses lane at ' + [x,z]);
  }
  console.log({ spans, probes: centres.length/2, reference });
};
