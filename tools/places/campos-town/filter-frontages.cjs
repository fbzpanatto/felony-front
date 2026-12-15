const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const out = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'campos-frontages-'));
const outfile = path.join(out, 'streets.cjs');
buildSync({
  stdin: {
    contents: `
      export { TownPack } from './town-pack';
      export { townRoad } from './town-road';
      export { TownBarriers } from './town-walls';
      export { RAIL_OFFSET } from '../real-road/real-road';
    `,
    resolveDir: path.resolve(__dirname, '../../../src/app/services/places/campos-town'),
  },
  bundle: true, platform: 'node', outfile,
});
const { TownPack, townRoad, TownBarriers, RAIL_OFFSET } = require(outfile);
fs.unlinkSync(outfile);
fs.rmdirSync(out);
const { roads, capivariAxis, tiles, sites } = JSON.parse(fs.readFileSync(0, 'utf8'));
const pack = new TownPack({ version: 1, place: 'campos-town', roads, capivariAxis, tiles }, tiles);
const accepted = new Set();
for (const tile of tiles) {
  const nearby = sites.filter(([x,,z]) =>
    Math.abs(x/100-tile.i*480) < 265 && Math.abs(z/100-tile.j*360) < 205);
  if (!nearby.length) continue;
  const steps = townRoad(pack, tile, new TownBarriers());
  let next = steps.next();
  while (!next.done) next = steps.next();
  const street = next.value;
  for (const i of street.spans) for (const side of [-1,1]) {
    if (street.skipEdge(street.sections[i],side)) continue;
    for (const s of [street.sections[i],street.sections[i+1]]) {
      const d = side*(s.radius + RAIL_OFFSET);
      const u = s.p.x+s.tz*d, v = s.p.z-s.tx*d;
      for (const site of nearby) {
        if (accepted.has(site)) continue;
        const [x,y,z,,a,b] = site;
        const dx = u-x/100, dz = v-z/100;
        if (Math.abs(dx)>19 || Math.abs(dz)>19 || side*(s.tx*b-s.tz*a)<900) continue;
        const reach = (dx*a+dz*b)/1000;
        if (reach < 12 || reach > 19 || Math.abs(dx*b-dz*a)>850) continue;
        if (Math.abs(y/100-s.p.y) > 1.1 || street.parapet(u,v)) continue;
        accepted.add(site);
      }
    }
  }
}
process.stdout.write(JSON.stringify(sites.map(site => accepted.has(site))));
