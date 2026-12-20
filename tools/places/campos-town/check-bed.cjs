const assert = require('node:assert/strict');

function finish(steps) {
  let next = steps.next();
  while (!next.done) next = steps.next();
  return next.value;
}

module.exports = function checkBed(world, tiles, api) {
  const { townGround, townRoad, TownBarriers } = api;
  const checkHouses = require("./check-houses.cjs")(api, world.pack);
  const checkWater = require('./check-water.cjs')(api, finish);
  const frontages = new Map([['home', 'casa-serrana'], ['repair', 'oficina-urbana'], ['safe', 'edificio-comercial']]);
  const seams = new Map();
  let checked = 0, shoulders = 0, maxDrop = 0, terraces = 0;
  for (const tile of tiles) {
    const barriers = new TownBarriers();
    const streets = finish(townRoad(world.pack, tile, barriers, world.route.sections[1]));
    const ground = finish(townGround(world, tile));
    if (api.ownsWalk(tile)) require('./check-girardi.cjs')(world,tile,ground,api);
    for (const spot of api.CAMPOS_SERVICES) {
      const x = spot.x - api.CAMPOS_TOP.x, z = spot.z - api.CAMPOS_TOP.z;
      if (world.pack.tile(Math.round(x/480), Math.round(z/360)) !== tile) continue;
      const facing = tile.terraces?.some(site => {
        const dx = x-site[0]/100, dz = z-site[2]/100;
        const along = (dx*site[4]+dz*site[5])/1000;
        if (along < 19 || along > 23 || Math.abs(dx*site[5]-dz*site[4]) > 1000) return false;
        return api.planLot(world.pack,tile,site,ground.floor).type === frontages.get(spot.type);
      });
      assert(facing, 'Missing service frontage at ' + spot.type);
      frontages.delete(spot.type);
      const deck = new api.TownDeck();
      for (const i of streets.spans) deck.add(streets.sections[i], streets.sections[i+1]);
      finish(api.townPavementMeshes(streets,deck));
      world.decks.set(tile,deck);
      const c = Math.cos(spot.yaw), s = Math.sin(spot.yaw);
      for (const u of [-4.5,0,4.5]) for (const v of [-4.5,0,4.5]) {
        const road = world.groundY(spot.x+c*u+s*v, spot.z-s*u+c*v);
        const error = spot.y + spot.grade*v - road;
        assert(Math.abs(error) < .04, 'Misaligned service marker at ' + spot.type);
      }
      world.decks.delete(tile);
    }
    require('./check-earthworks.cjs')(world,tile,ground,seams);
    checkWater(tile, ground, world.water);
    checkHouses(tile, ground.floor, streets, barriers);
    terraces += tile.terraces?.length ?? 0;
    for (const i of streets.spans) {
      const s = streets.sections[i];
      for (const side of [-1,1]) {
        if (streets.skipEdge(s,side)) continue;
        const x = s.p.x + side*s.tz*(s.radius+.7), z = s.p.z - side*s.tx*(s.radius+.7);
        if (x < tile.minX || x > tile.minX+480 || z < tile.minZ || z > tile.minZ+360) continue;
        const drop = streets.level(x,z)-ground.floor(x,z);
        assert(drop > 0 && drop < 1, 'Exposed or buried shoulder at ' + [x,z,drop]);
        maxDrop = Math.max(maxDrop,drop);
        shoulders++;
      }
    }
    for (const dx of [-6, 240, 486]) for (const dz of [-6, 180, 366]) {
      assert(Number.isFinite(ground.floor(tile.minX + dx, tile.minZ + dz)), 'Invalid shadow height');
    }
    for (const s of streets.sections) {
      for (const ratio of [-1, -.92, -.5, 0, .5, .92, 1]) {
        const x = s.p.x + ratio * s.tz * s.radius;
        const z = s.p.z - ratio * s.tx * s.radius;
        if (x < tile.minX || x > tile.minX + 480 || z < tile.minZ || z > tile.minZ + 360) continue;
        assert(streets.level(x,z) > ground.floor(x,z), 'Terrain intersects pavement at ' + [x,z]);
        checked++;
      }
    }
    ground.mesh.geometry.dispose();
  }
  checkWater.finish();
  checkHouses.finish();
  assert.equal(frontages.size, 0);
  assert(checked && shoulders && terraces);
  console.log({shoulders,maxDrop,terraces});
  console.log('Pavement clearance samples', checked);
};
