// Drives the centre of every lane of the pack and lists where a kerb or a wall of another road pushes the car.
// Lane centres are free by construction, so every push is an invisible wall.
// Also lists kerbs that leave the height of every street beside them, such as a parapet that sags to the ground.
// SHARD=k/n runs one part.
const { m, packs, world, W, D, shard } = require('./client-city.cjs');
const PUSH = .15, STEP = 4, BESIDE = 3.5, SAG = 2;

const spots = new Map();
let probes = 0;
function report(kind, x, z, pack, metres, worst, detail) {
  const at = [kind, Math.round(x / 25), Math.round(z / 25), pack.level].join(), spot = spots.get(at) ?? { kind, metres: 0, worst: 0 };
  const line = `${kind} ${worst.toFixed(2)} m at ${x.toFixed(0)},${z.toFixed(0)} level ${pack.level} ${detail}`;
  spots.set(at, { kind, metres: spot.metres + metres, worst: Math.max(worst, spot.worst), line: worst > spot.worst ? line : spot.line });
}

function sagging(pack, tile, rails) {
  const spans = [...pack.spans(tile, 60)];
  for (const e of new Set([...rails.grid.values()].flat())) {
    const x = e.x + e.dx / 2, z = e.z + e.dz / 2, top = (e.top + e.endTop) / 2;
    let off = Infinity;
    for (const s of spans) {
      const t = Math.max(0, Math.min(1, ((x - s.x) * s.dx + (z - s.z) * s.dz) * s.invLengthSq));
      if (Math.hypot(x - s.x - t * s.dx, z - s.z - t * s.dz) - s.radius - t * (s.endRadius - s.radius) < BESIDE) off = Math.min(off, Math.abs(s.y + t * s.dy - top));
    }
    if (off > SAG && off < Infinity) report('sags', x, z, pack, Math.hypot(e.dx, e.dz), off, '');
  }
}

const push = new m.Vector2();
for (const [i, j] of shard()) {
  for (const pack of packs) if (world.barriers.has(pack.tile(i, j))) sagging(pack, pack.tile(i, j), world.barriers.get(pack.tile(i, j)));
  for (const pack of packs) for (const s of pack.spans(pack.tile(i, j))) {
    if (Math.round((s.x + s.dx / 2) / W) !== i || Math.round((s.z + s.dz / 2) / D) !== j) continue;
    const length = Math.hypot(s.dx, s.dz), lanes = Math.max(1, Math.round(2 * Math.min(s.radius, s.endRadius) / s.laneWidth - .05));
    const steps = Math.max(1, Math.round(length / STEP));
    for (let k = 0; k < steps * lanes; k++) {
      const t = (Math.floor(k / lanes) + .5) / steps, off = (k % lanes + .5 - lanes / 2) * s.laneWidth, y = s.y + t * s.dy;
      const x = s.x + t * s.dx + s.dz / length * off, z = s.z + t * s.dz - s.dx / length * off;
      world.atHeight(y);
      probes++;
      const depth = world.push(x, z, .9, push);
      if (depth > PUSH) report('pushes', x, z, pack, length / steps, depth, `y ${y.toFixed(1)} ${s.road.name ?? '-'}`);
    }
  }
}
const all = [...spots.values()].sort((a, b) => b.metres - a.metres);
const total = kind => all.filter(s => s.kind === kind).reduce((sum, s) => sum + s.metres, 0);
console.log(`${probes} lane probes: walls push over ${total('pushes').toFixed(0)} m of lane, ${total('sags').toFixed(0)} m of kerb off its street`);
for (const s of all.slice(0, 25)) console.log(`  ${s.metres.toFixed(0)} m, ${s.line}`);
process.exitCode = total('pushes') > 20 || total('sags') > 20 ? 1 : 0;
