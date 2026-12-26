// The open cuttings of the tunnels: ground left standing over their roads, ground missing beyond their walls,
// and walls inside a street on the ground.
const { m, manifest, ground, W, D, cuttings } = require('./client-city.cjs');
// The hole ends inside the wall's own thickness, which starts from nothing where the cutting emerges.
const STANDS = .1, OPEN = .25, INSIDE = .5;

const left = [], open = [], clash = [];
/** On the road side of some wall line: the opening of the next road, round the tip of narrow land. */
const claimed = (works, x, z) => works.edges.some(({ a, b }) => {
  const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  const u = x - a.x - t * dx, v = z - a.z - t * dz;
  return u * a.nx + v * a.nz < 0 && Math.hypot(u, v) < 2;
});
const past = (works, x, z) => [...works.mouths.values()].some(mouth => Math.hypot(x - mouth.x, z - mouth.z) < mouth.half + 5 && m.past(mouth, x, z) > -.3);
let probes = 0, metres = 0;
for (const { i, j } of manifest.tiles) {
  const { site, works, hole = () => Infinity } = cuttings(i, j);
  const here = (x, z) => Math.round(x / W) === i && Math.round(z / D) === j;
  for (const s of site.cuts) {
    const length = Math.hypot(s.dx, s.dz), steps = Math.ceil(length);
    if (here(s.x + s.dx / 2, s.z + s.dz / 2)) metres += length;
    for (let k = 0; k <= steps; k++) for (let f = -5; f <= 5; f++) {
      const t = k / steps, r = f / 5 * (s.radius + t * (s.endRadius - s.radius) - .4);
      const x = s.x + t * s.dx + s.dz / length * r, z = s.z + t * s.dz - s.dx / length * r, y = s.y + t * s.dy;
      if (!here(x, z) || site.floor(x, z) < y || m.streetEdge(ground, x, z) < 0) continue;
      if ([s.a, s.b].some(n => works.mouths.has(n) && m.past(works.mouths.get(n), x, z) > -.05)) continue;
      probes++;
      const d = hole(x, z);
      if (d > STANDS) left.push([x, z, d]);
    }
  }
  for (const { a, b, own, open: cut } of works.edges) {
    if (!own || !cut) continue;
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, at = (p, q) => p + (q - p) * t, walls = a.stands && b.stands;
      const x = at(a.x, b.x), z = at(a.z, b.z), out = walls ? at(a.thick, b.thick) + .15 : .1;
      const depth = -ground.clearance(x, z, 1), back = at(a.cut, b.cut) - .3, p = x + at(a.nx, b.nx) * back, q = z + at(a.nz, b.nz) * back;
      if (walls && site.floor(p, q) > at(a.road, b.road) + .15 && m.streetEdge(ground, p, q) > 0 && hole(p, q) > STANDS && !past(works, p, q)) left.push([p, q, Math.min(9, hole(p, q))]);
      if (walls && depth > INSIDE && at(a.top, b.top) > ground.streetLevel(x, z) + .1) clash.push([x, z, depth]);
      if (a.divider || b.divider) continue;
      const u = x + at(a.nx, b.nx) * out, w = z + at(a.nz, b.nz) * out;
      if (m.streetEdge(ground, u, w) < .7) continue;
      probes++;
      const d = -hole(u, w);
      if (d > OPEN && !claimed(works, u, w)) open.push([u, w, d]);
    }
  }
}

/** Places with several bad probes: one alone is the rough end of a wall. */
const places = list => list.sort((a, b) => b[2] - a[2]).reduce((found, p) => {
  const near = found.find(o => Math.hypot(o[0] - p[0], o[1] - p[1]) < 12);
  if (near) near[3]++; else found.push([...p, 1]);
  return found;
}, []).filter(p => p[3] > 2);
console.log(`${(metres / 1000).toFixed(2)} km of open cutting, ${probes} probes`);
for (const [name, list] of [['ground standing over the road or its walk', left], ['ground missing beyond a wall', open], ['walls inside a street on the ground', clash]]) {
  const spots = places(list);
  console.log(`${spots.length} places: ${name}`, ...spots.slice(0, 12).map(([x, z, d]) => `${x.toFixed(0)},${z.toFixed(0)} by ${d.toFixed(2)} m`));
  if (spots.length) process.exitCode = 1;
}
