const assert = require('node:assert/strict');

module.exports = function checkWater({ THREE, townWaterMesh }, finish) {
  const gaps = [
    [1600,-1450], [1640,-1467], [1680,-1484], [1740,-1494.5], [1810,-1507.75], [1870,-1521.5],
    [4590.8,-3597.5], [4234.4,-3613.6], [3671.9,-3434.4], [3591.3,-3365.6],
    [3555.7,-3334], [3554,-3333.1], [3511.6,-3302.4], [3486.5,-3286.2],
    [3015.1,-2784.7], [2944.1,-2789.2], [2610.5,-2642.1], [1981.2,-1659.5],
    [793.4,-663.8], [791.4,-663.5], [789.5,-663.2], [720.8,-642.9],
    [540.1,-569.9], [538.2,-569.7], [530.5,-568.8], [528.6,-568.6],
    [419.4,-526.4], [417.6,-525.7], [350.3,-495.1], [213.9,-362.8],
    [3786.31,-1227.31], [-1220.64,-382.25],
  ];
  const sections = gaps.map(point => [point]);
  // The channel shifts sideways between parallel streets across the tile boundary.
  for (let m = 0; m <= 60; m++) {
    const row = [];
    for (let offset = -6; offset <= 6; offset += .5) {
      row.push([2610.45 + .898*m + .44*offset, -2642.06 - .44*m + .898*offset]);
    }
    sections.push(row);
  }
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0,-1,0));
  const pending = new Set(sections);
  function check(tile, ground, water) {
    let mesh;
    for (const section of pending) {
      for (const [x,z] of section) {
        if (Math.round(x/480) !== tile.i || Math.round(z/360) !== tile.j) continue;
        mesh ??= finish(townWaterMesh(water,tile,ground.mesh.geometry));
        assert(mesh, 'Missing river mesh at ' + [x,z]);
        ray.ray.origin.set(x,1000,z);
        const hit = ray.intersectObject(mesh)[0];
        if (!hit) continue;
        const { face, barycoord: b } = hit, depth = mesh.geometry.attributes.bedDepth;
        if (b.x*depth.getX(face.a) + b.y*depth.getX(face.b) + b.z*depth.getX(face.c) <= .025) continue;
        assert(hit.point.y - ground.floor(x,z) > .025, 'River intersects ground at ' + [x,z]);
        pending.delete(section);
        break;
      }
    }
    mesh?.geometry.dispose();
  }
  check.finish = () => assert.equal(pending.size,0,'Dry river sections near ' + [...pending].map(s => s[s.length >> 1]));
  return check;
};
