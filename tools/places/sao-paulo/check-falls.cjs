// Slides a car sideways off every street, on every level, and lists where nothing stops it before a drop.
// Builds the walls and decks the way sao-paulo-stream.ts does and asks the game for the ground under the car.
// SHARD=k/n runs one part, AREA=x,z,r only the tiles around a point. OUT=file saves the spots as JSON.
const fs = require('node:fs');
const { m, manifest, packs, world, W, D, shard } = require('./client-city.cjs');
const CAR = .9, STEP = .3, REACH = 18, VERGE = 3, DROP = 1.2;

const normal = new m.Vector2();
const paved = (x, z) => packs.some(p => p.clearance(x, z, 1) < 0);
/** Where the car falls when it leaves the street sideways, or null when a wall or level ground holds it. */
function slide(x, z, nx, nz, y) {
  const pos = new m.Vector2(x, z);
  let off = 0, stuck = 0, bare = 0;
  while (off < REACH) {
    world.atHeight(y);
    pos.x += nx * STEP;
    pos.y += nz * STEP;
    world.collide(pos, CAR, normal);
    const next = (pos.x - x) * nx + (pos.y - z) * nz;
    if (next < off + STEP * .3) { if (++stuck > 4) return null; } else stuck = 0;
    off = Math.max(off, next);
    const floor = world.groundY(pos.x, pos.y);
    if (floor === null) return null;
    if (y - floor > DROP) return { x: pos.x, z: pos.y, from: y, to: floor };
    y = floor;
    bare = paved(pos.x, pos.y) ? 0 : bare + STEP;
    if (bare > VERGE) return null;
  }
  return null;
}

const [ax, az, ar] = (process.env.AREA ?? '0,0,1e9').split(',').map(Number);
const near = manifest.tiles.filter(({ i, j }) => Math.abs(i * W - ax) < W / 2 + ar && Math.abs(j * D - az) < D / 2 + ar);
const falls = [];
let slides = 0;
for (const [i, j] of shard(near)) {
  for (const pack of packs) for (const s of pack.spans(pack.tile(i, j))) {
    if (Math.round((s.x + s.dx / 2) / W) !== i || Math.round((s.z + s.dz / 2) / D) !== j) continue;
    const length = Math.hypot(s.dx, s.dz), steps = Math.max(1, Math.round(length / 5));
    for (let k = 0; k < steps; k++) for (const side of [-1, 1]) {
      const t = (k + .5) / steps, nx = side * s.dz / length, nz = -side * s.dx / length;
      const start = s.radius + t * (s.endRadius - s.radius) - 1.6, x = s.x + t * s.dx + nx * start, z = s.z + t * s.dz + nz * start;
      if (Math.hypot(x - ax, z - az) > ar) continue;
      slides++;
      const fall = slide(x, z, nx, nz, s.y + t * s.dy);
      if (!fall) continue;
      const lands = packs.filter(p => p.clearance(fall.x, fall.z, 1) < 0 && Math.abs(p.streetLevel(fall.x, fall.z) - fall.to) < .5).map(p => p.level);
      falls.push({ x: +fall.x.toFixed(1), z: +fall.z.toFixed(1), level: pack.level, y: +fall.from.toFixed(1), drop: +(fall.from - fall.to).toFixed(1), metres: +(length / steps).toFixed(1), start: [+x.toFixed(1), +z.toFixed(1)], edge: +pack.clearance(fall.x, fall.z, 9).toFixed(1), lands: lands.length ? 'level ' + lands.join('+') : 'ground', name: s.road.name ?? '-' });
    }
  }
}
const total = falls.reduce((sum, f) => sum + f.metres, 0);
console.log(`${slides} slides: ${falls.length} fall more than ${DROP} m, ${total.toFixed(0)} m of open edge`);
for (const f of [...falls].sort((a, b) => b.drop - a.drop).slice(0, 25)) console.log(`  drop ${f.drop} m at ${f.x},${f.z} level ${f.level} y ${f.y} onto ${f.lands}, ${f.name}`);
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(falls));
process.exitCode = total > 100 ? 1 : 0;
