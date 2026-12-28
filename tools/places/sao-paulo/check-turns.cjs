// Drives a car's width through every turn the traffic uses and lists where a kerb or a wall pushes it: node check-turns.cjs [rows]
// check-walls.cjs covers the lanes; this covers the turns between them. Needs out/server-lanes.bin from check-server.cjs. SHARD=k/n runs one part.
const fs = require('node:fs'), path = require('node:path');
const { deserialize } = require('node:v8');
const { m, world, W, D, shard } = require('./client-city.cjs');
const PUSH = .15, STEP = .5, HALF = .9, SMALLEST_RADIUS = 4;
const { graph: { paths } } = deserialize(fs.readFileSync(path.join(__dirname, 'out/server-lanes.bin')));
const O = { x: -480, z: -1080 }, byTile = new Map();
for (const turn of paths) {
  if (turn.kind !== 'connector' || (turn.turnRadius ?? 0) < SMALLEST_RADIUS) continue;
  const mid = turn.xs.length >> 1, tile = Math.round((turn.xs[mid] - O.x) / W) + ',' + Math.round((turn.zs[mid] - O.z) / D);
  byTile.set(tile, [...byTile.get(tile) ?? [], turn]);
}
const push = new m.Vector2(), spots = [];
let turns = 0;
for (const [i, j] of shard()) for (const turn of byTile.get(i + ',' + j) ?? []) {
  turns++;
  let worst = 0, at = '';
  for (let s = 0, k = 0; s < turn.length; s += STEP) {
    while (k + 2 < turn.cum.length && turn.cum[k + 1] < s) k++;
    const f = (s - turn.cum[k]) / (turn.cum[k + 1] - turn.cum[k] || 1), mix = a => a[k] + (a[k + 1] - a[k]) * f;
    const x = mix(turn.xs) - O.x, z = mix(turn.zs) - O.z;
    world.atHeight(mix(turn.ys));
    world.atHeight(world.groundY(x, z) ?? mix(turn.ys));
    const depth = world.push(x, z, HALF, push);
    if (depth > worst) [worst, at] = [depth, `${x.toFixed(1)},${z.toFixed(1)}`];
  }
  if (worst > PUSH) spots.push({ worst: +worst.toFixed(2), at, turn: turn.id, radius: +turn.turnRadius.toFixed(1), length: +turn.length.toFixed(0) });
}
console.log(`${turns} turns driven, ${spots.length} pushed off their line by a kerb or a wall`);
for (const spot of spots.sort((a, b) => b.worst - a.worst).slice(0, Number(process.argv[2] ?? 25))) console.log(JSON.stringify(spot));
process.exitCode = spots.length ? 1 : 0;
