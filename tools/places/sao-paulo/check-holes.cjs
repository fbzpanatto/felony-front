// Looks straight down on every tile and lists what the player should not see: nothing at all where the ground was cut away,
// the bare roof of a tunnel, and ground lying over a street or its walk. SHARD=k/n runs one part. Exits 1 on any.
const { ground, W, D, terrain, built, around, shard } = require('./client-city.cjs');
const CELL = .15, LEAST_M2 = .1, NEAR = 6, COVERED = .03, BURIED = 2.5, LINER = 0x4a4844;
const COLS = Math.ceil(W / CELL), ROWS = Math.ceil(D / CELL);

const raster = () => new Float32Array(COLS * ROWS).fill(-Infinity);

/** The height of the highest triangle over the middle of every cell. */
function cover(tops, geometry, x0, z0) {
  const at = geometry.getAttribute('position'), index = geometry.index, count = index ? index.count : at.count;
  for (let k = 0; k < count; k += 3) {
    const [a, b, c] = [k, k + 1, k + 2].map(n => index ? index.getX(n) : n);
    const ax = (at.getX(a) - x0) / CELL, az = (at.getZ(a) - z0) / CELL, bx = (at.getX(b) - x0) / CELL, bz = (at.getZ(b) - z0) / CELL;
    const cx = (at.getX(c) - x0) / CELL, cz = (at.getZ(c) - z0) / CELL, area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    if (Math.abs(area) < 1e-6 || Math.min(ax, bx, cx) > COLS || Math.max(ax, bx, cx) < 0) continue;
    const ay = at.getY(a), u = at.getY(b) - ay, w = at.getY(c) - ay;
    const gx = (u * (cz - az) - w * (bz - az)) / area, gz = (w * (bx - ax) - u * (cx - ax)) / area;
    const top = Math.max(0, Math.ceil(Math.min(az, bz, cz) - .5)), foot = Math.min(ROWS - 1, Math.floor(Math.max(az, bz, cz) - .5));
    for (let v = top; v <= foot; v++) {
      const z = v + .5;
      let left = Infinity, right = -Infinity;
      for (const [px, pz, qx, qz] of [[ax, az, bx, bz], [bx, bz, cx, cz], [cx, cz, ax, az]]) {
        if (z < Math.min(pz, qz) || z > Math.max(pz, qz)) continue;
        const x = pz === qz ? [px, qx] : [px + (qx - px) * (z - pz) / (qz - pz)];
        left = Math.min(left, ...x);
        right = Math.max(right, ...x);
      }
      const from = Math.max(0, Math.ceil(left - .52)), to = Math.min(COLS - 1, Math.floor(right - .48));
      for (let n = from, cell = v * COLS + from; n <= to; n++, cell++) tops[cell] = Math.max(tops[cell], ay + (n + .5 - ax) * gx + (z - az) * gz);
    }
  }
}

/** Groups of marked cells that touch each other, as [x, z, m², heights] at their worst cell. */
function* groups(marked, x0, z0, excess, heights) {
  for (let v = 0; v < ROWS; v++) for (let u = 0; u < COLS; u++) {
    if (!marked[v * COLS + u]) continue;
    const queue = [[u, v]];
    marked[v * COLS + u] = 0;
    let size = 0, worst = v * COLS + u;
    while (queue.length) {
      const [p, q] = queue.pop();
      size++;
      if (excess(q * COLS + p) > excess(worst)) worst = q * COLS + p;
      for (const [n, o] of [[p + 1, q], [p - 1, q], [p, q + 1], [p, q - 1]]) {
        if (n < 0 || o < 0 || n >= COLS || o >= ROWS || !marked[o * COLS + n]) continue;
        marked[o * COLS + n] = 0;
        queue.push([n, o]);
      }
    }
    if (size * CELL * CELL >= LEAST_M2) yield [x0 + (worst % COLS + .5) * CELL, z0 + (Math.floor(worst / COLS) + .5) * CELL, size * CELL * CELL, heights(worst)];
  }
}

const found = { 'holes through the world': [], 'bare tunnel roofs': [], 'ground over a street': [] };
let looked = 0;
for (const [i, j] of shard()) {
  const x0 = (i - .5) * W, z0 = (j - .5) * D, soil = raster(), street = raster(), liner = raster();
  for (const geometry of terrain(i, j)) cover(soil, geometry, x0, z0);
  around(i, j, (u, v) => {
    for (const mesh of built.get(ground.tile(u, v)) ?? []) cover(mesh.material.color?.getHex() === LINER ? liner : street, mesh.geometry, x0, z0);
  });
  looked++;
  const tests = [
    [k => soil[k] === -Infinity && street[k] === -Infinity && liner[k] === -Infinity, () => 0],
    [k => liner[k] > Math.max(soil[k], street[k]) + COVERED, k => liner[k] - Math.max(soil[k], street[k])],
    [k => soil[k] > street[k] + COVERED && soil[k] < street[k] + BURIED && liner[k] < street[k], k => soil[k] - street[k]],
  ];
  const heights = k => `ground ${soil[k].toFixed(2)} street ${street[k].toFixed(2)} tunnel ${liner[k].toFixed(2)}`;
  Object.values(found).forEach((list, n) => {
    const marked = new Uint8Array(COLS * ROWS);
    const [test, excess] = tests[n];
    for (let k = 0; k < marked.length; k++) marked[k] = test(k) ? 1 : 0;
    list.push(...groups(marked, x0, z0, excess, heights));
  });
}
console.log(`${looked} tiles`);
for (const [name, list] of Object.entries(found)) {
  const places = list.sort((a, b) => b[2] - a[2]).reduce((all, p) => {
    if (!all.some(o => Math.hypot(o[0] - p[0], o[1] - p[1]) < NEAR)) all.push(p);
    return all;
  }, []);
  console.log(`${name}: ${list.length} in ${places.length} places, ${list.reduce((sum, p) => sum + p[2], 0).toFixed(1)} m²`);
  for (const [x, z, area, at] of places.slice(0, +(process.argv[2] ?? 12))) console.log(`  ${x.toFixed(1)},${z.toFixed(1)} ${area.toFixed(2)} m² ${at}`);
  if (list.length) process.exitCode = 1;
}
