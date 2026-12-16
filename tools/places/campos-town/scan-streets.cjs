const assert = require('node:assert/strict');

module.exports = function scanStreets(world, tiles, api) {
  const { THREE, TownBarriers, TownDeck, townRoad, townPavementMeshes, drain, pavementTones, CAMPOS_TOP: top } = api;
  const { pack } = world;
  const ways = new Set(), loaded = new Map();
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0,-1,0));
  const a = new THREE.Vector3(), b = a.clone(), c = a.clone(), hit = a.clone();
  const stats = { tiles: 0, ways: 0, spans: 0, faces: 0, overlaps: 0, mismatches: 0, steps: 0 };
  let worst = 0, worstStep = 0;
  const cell = (x,z) => Math.floor(x/4)*65536 + Math.floor(z/4);

  function load(tile) {
    if (loaded.has(tile)) return;
    const road = drain(townRoad(pack,tile,new TownBarriers(),world.route.sections[1],world.grade));
    const deck = new TownDeck();
    for (const k of road.spans) deck.add(road.sections[k], road.sections[k+1]);
    const meshes = drain(townPavementMeshes(road,deck));
    const batches = [];
    for (const { geometry } of meshes) {
      const p = geometry.attributes.position, color = geometry.attributes.color, index = geometry.index.array;
      const cells = new Map(), faces = [];
      for (let k = 0; k < index.length; k += 3) {
        const i = index[k];
        if (Math.abs(color.getX(i)-pavementTones.asphalt.r) > 1e-6) continue;
        a.fromBufferAttribute(p,i);
        b.fromBufferAttribute(p,index[k+1]);
        c.fromBufferAttribute(p,index[k+2]);
        if ((b.z-a.z)*(c.x-a.x) <= (c.z-a.z)*(b.x-a.x)) continue;
        faces.push(k);
        for (let x = Math.floor(Math.min(a.x,b.x,c.x)/4); x <= Math.max(a.x,b.x,c.x)/4; x++) {
          for (let z = Math.floor(Math.min(a.z,b.z,c.z)/4); z <= Math.max(a.z,b.z,c.z)/4; z++) {
            const key = cell(x*4,z*4);
            if (!cells.has(key)) cells.set(key,[]);
            cells.get(key).push(k);
          }
        }
      }
      batches.push({ p,index,cells,faces,geometry });
    }
    loaded.set(tile,{ batches, spans: road.spans.length });
    world.decks.set(tile,deck);
  }

  function check(x,z,y,nearby) {
    const actual = world.groundY(top.x+x,top.z+z) - top.y;
    stats.faces++;
    let visible = y;
    if (Math.abs(actual-y) > 1e-5) {
      ray.origin.set(x,y+100,z);
      for (const {p,index,cells} of nearby) {
        const candidates = cells.get(cell(x,z));
        if (!candidates) continue;
        for (const k of candidates) {
          a.fromBufferAttribute(p,index[k]);
          b.fromBufferAttribute(p,index[k+1]);
          c.fromBufferAttribute(p,index[k+2]);
          if (ray.intersectTriangle(a,b,c,true,hit)) visible = Math.max(visible,hit.y);
        }
      }
      if (visible > y+1e-5) stats.overlaps++;
    }
    const error = Math.abs(actual-visible);
    if (!Number.isFinite(error) || error > .001) {
      stats.mismatches++;
      if (error > worst || !Number.isFinite(error)) {
        worst = error;
        console.log('Support mismatch', {x,z,actual,visible});
      }
    }
    if (pack.clearance(x,z) > -.5) return;
    const step = Math.max(Math.abs(world.groundY(top.x+x+.05,top.z+z)-top.y-actual),
      Math.abs(world.groundY(top.x+x,top.z+z+.05)-top.y-actual));
    if (step > .02) {
      stats.steps++;
      if (step > worstStep) {
        worstStep = step;
        console.log('Height step', {x,z,step});
      }
    }
  }

  const order = [...tiles].sort((a,b) => a.j-b.j || a.i-b.i);
  for (const tile of order) {
    for (const [owner, data] of loaded) {
      if (owner.j >= tile.j-1) continue;
      for (const batch of data.batches) batch.geometry.dispose();
      loaded.delete(owner);
      world.decks.delete(owner);
    }
    const nearby = [];
    for (let i = tile.i-1; i <= tile.i+1; i++) for (let j = tile.j-1; j <= tile.j+1; j++) {
      const owner = pack.tile(i,j);
      if (!owner) continue;
      load(owner);
      nearby.push(...loaded.get(owner).batches);
    }
    for (const row of tile.roads) ways.add(row[0]);
    const { spans,batches } = loaded.get(tile);
    stats.spans += spans;
    for (const { p,index,faces } of batches) for (const k of faces) {
      a.fromBufferAttribute(p,index[k]);
      b.fromBufferAttribute(p,index[k+1]);
      c.fromBufferAttribute(p,index[k+2]);
      check((a.x+b.x+c.x)/3,(a.z+b.z+c.z)/3,(a.y+b.y+c.y)/3,nearby);
    }
    if (++stats.tiles % 30 === 0) console.log('Tiles', stats.tiles, 'faces',stats.faces);
  }
  stats.ways = ways.size;
  console.log(stats);
  assert.equal(stats.tiles, pack.manifest.tiles.length);
  assert(stats.faces > 0);
  assert.equal(stats.mismatches,0);
  assert.equal(stats.steps,0);
};
