const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'campos-infill-'));
const outfile = path.join(dir,'lots.cjs');
buildSync({
  stdin: {
    contents: `
      import '../../challenges/mountain/campos-fixture';
      export { TownPack } from './town-pack';
      export { TownWorld } from './town-world';
      export { townGround } from './town-ground';
      export { planLot } from './town-lots';
      export { drain } from '../../city/street-pacer';
    `,
    resolveDir: path.resolve(__dirname, '../../../src/app/services/places/campos-town'),
  },
  bundle: true, platform: 'node', outfile,
});
const { TownPack, TownWorld, townGround, planLot, drain } = require(outfile);
fs.unlinkSync(outfile);
fs.rmdirSync(dir);
const { manifest, tiles, original, review, keep } = JSON.parse(fs.readFileSync(0,'utf8'));
function survey(tiles) {
  const pack = new TownPack({ ...manifest, tiles },tiles);
  const world = new TownWorld(pack);
  const floors = new Map();
  function floor(tile) {
    if (!floors.has(tile)) floors.set(tile,drain(townGround(world,tile)).floor);
    return floors.get(tile);
  }
  return { pack, floor };
}
const { pack, floor } = survey(tiles);
const before = keep && survey(tiles.map((tile,i) => ({ ...tile, terraces: tile.terraces?.slice(0,original[i]) })));

// A new bank can tilt the ground of a finished lot and shrink its building.
function altered(lot,i,site) {
  if (!before) return false;
  const tile = tiles[i], old = planLot(before.pack,before.pack.tile(tile.i,tile.j),site,before.floor(before.pack.tile(tile.i,tile.j)));
  return old.type !== lot.type || Math.abs(old.size-lot.size) > .01;
}

function fits({corners,base,x,z,fx,fz,interior}) {
  if (pack.clearance(x,z) <= 14.1 || !interior && pack.clearance(x+23*fx,z+23*fz)>0) return false;
  for (const [i,[a,b]] of corners.entries()) {
    const [c,d] = corners[(i+1)%4];
    for (let j=0; j<80; j++) {
      const u = a+(c-a)*j/80, v = b+(d-b)*j/80;
      const tile = pack.tile(Math.round(u/480),Math.round(v/360));
      if (!tile || pack.clearance(u,v)<=5.01) return false;
      const depth = floor(tile)(u,v)-base;
      if (depth < .005 || depth > .295) return false;
    }
  }
  for (let u=Math.floor((x-20)/4)*4; u<x+20; u+=4) {
    for (let v=Math.floor((z-20)/4)*4; v<z+20; v+=4) {
      const tile = pack.tile(Math.round(u/480),Math.round(v/360));
      if (!tile || u+4>tile.minX+480 || v+4>tile.minZ+360) continue;
      const level = floor(tile), h = level(u,v);
      if (Math.hypot(level(u+4,v)-h,level(u,v+4)-h)>7.9) return false;
    }
  }
  return true;
}

function separate(a,b) {
  if ((a.x-b.x)**2+(a.z-b.z)**2>900) return true;
  for (const {fx,fz} of [a,b]) for (const [u,v] of [[fx,fz],[fz,-fx]]) {
    const project = ([x,z]) => x*u+z*v;
    const p = a.corners.map(project), q = b.corners.map(project);
    if (Math.min(...p)-Math.max(...q)>=1.5 || Math.min(...q)-Math.max(...p)>=1.5) return true;
  }
  return false;
}

function levelSite(tile,site) {
  const [x,y,z] = site;
  for (let k=0; k<8; k++) {
    const h = floor(tile)(x/100+3*Math.cos(k*Math.PI/4),z/100+3*Math.sin(k*Math.PI/4));
    if (Math.abs(h-y/100) >= .025) return false;
  }
  return true;
}

const fixed = [], infill = [], rejected = [], protect = [];
for (const [i,tile] of tiles.entries()) {
  for (const [j,site] of (tile.terraces ?? []).entries()) {
    const lot = planLot(pack,tile,site,floor(tile));
    if (j < original[i]) {
      fixed.push(lot);
      if (review && (!levelSite(tile,site) || !fits(lot) || altered(lot,i,site))) protect.push(lot);
    } else if (review && !levelSite(tile,site)) rejected.push([i,j]);
    else infill.push({lot,i,j});
  }
}
for (const {lot,i,j} of infill) {
  if (!protect.some(p => Math.hypot(p.x-lot.x,p.z-lot.z)<23) && fits(lot) && fixed.every(other => separate(lot,other))) fixed.push(lot);
  else rejected.push([i,j]);
}
process.stdout.write(JSON.stringify(rejected));
