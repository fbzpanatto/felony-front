const assert = require('node:assert/strict');
const { Vector2 } = require('three');

function checkJoints(pack, tile, TownBarriers, townRoad, x, z, radius) {
  const barriers = new TownBarriers();
  const steps = townRoad(pack,tile,barriers);
  let result = steps.next();
  while (!result.done) result = steps.next();
  const road = result.value;
  const normal = new Vector2();
  const joints = new Map();
  for (const i of road.spans) {
    const a = road.sections[i], b = road.sections[i+1];
    if (Math.hypot(a.p.x-x,a.p.z-z) > radius + 10) continue;
    for (const side of [-1,1]) {
      if (road.skipEdge(a,side)) continue;
      const edge = s => new Vector2(s.p.x + side*s.tz*(s.radius+.7),s.p.z - side*s.tx*(s.radius+.7));
      const start = edge(a), end = edge(b);
      const mid = start.clone().lerp(end,.5);
      assert(barriers.push(mid.x,mid.y,.05,normal) > 0, 'Missing collision under visible rail');
      for (const tip of [start,end]) {
        if (Math.hypot(tip.x-x,tip.y-z) > radius) continue;
        const key = [tip.x.toFixed(4),tip.y.toFixed(4),(tip === start ? a : b).p.y.toFixed(4)].join(',');
        joints.set(key,(joints.get(key) ?? 0)+1);
      }
    }
  }
  assert(joints.size > 0);
  for (const [key,count] of joints) assert.equal(count,2,'Loose rail at ' + key);
  return barriers;
}

module.exports = function checkCorners({ TownPack, TownBarriers, townRoad }, town) {
  checkJoints(town, town.tile(1,-3), TownBarriers, townRoad, 319, -1108, 16);
  checkJoints(town, town.tile(1,-3), TownBarriers, townRoad, 361, -1111, 16);
  checkJoints(town, town.tile(9,-9), TownBarriers, townRoad, 4140, -3401, 26);
  checkJoints(town, town.tile(1,-3), TownBarriers, townRoad, 630, -1220, 15);
  checkJoints(town, town.tile(9,-10), TownBarriers, townRoad, 4285, -3517, 14);
  checkJoints(town, town.tile(8,-3), TownBarriers, townRoad, 3926, -1129, 14);
  checkJoints(town, town.tile(3,-3), TownBarriers, townRoad, 1311, -1137, 14);
  checkJoints(town, town.tile(7,-10), TownBarriers, townRoad, 3348, -3624, 14);
  const tile = { i: 0, j: 0, minX: -240, minZ: -180, h: Array(49 * 37).fill(0), roads: [] };
  let id = 1;
  for (const [dx, dz] of [[1,0],[0,1],[-1,0],[0,-1]]) {
    let from = 1;
    for (let d = 0; d < 4000; d += 1000) {
      tile.roads.push([1,from,++id,dx*d,0,dz*d,dx*(d+1000),0,dz*(d+1000)]);
      from = id;
    }
  }
  const manifest = { place:'campos-town', version:1, tiles:[tile],
    roads:{1:{highway:'primary',lanes:2,oneWay:false}} };
  const pack = new TownPack(manifest,[tile]);
  const barriers = checkJoints(pack, tile, TownBarriers, townRoad, 0, 0, 14);
  const normal = new Vector2();
  for (const sx of [-1,1]) for (const sz of [-1,1]) {
    let hit = false;
    for (let d = 0; d <= 12; d += .1) {
      assert.equal(barriers.push(sx*d,sz*3,1.2,normal),0);
      assert.equal(barriers.push(sx*3,sz*d,1.2,normal),0);
      if (barriers.push(sx*d,sz*d,.1,normal)) hit = true;
    }
    assert(hit,'Open corner into grass');
  }
};
