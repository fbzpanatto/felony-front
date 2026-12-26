// node tools/places/sao-paulo/check-kerbs.cjs [rows] : kerbs that end in the open, meet at different heights or jump along
// their line. Exits 1 on any. Dents, where a kerb turns one way and back within 4 m, are only listed: a few are right.
const { m, packs } = require('./client-city.cjs');

const MET_M = .12, STEP_M = .08, JUMP_M = .25, SLOPE = 1.2, APART_M = 3, CELL = 2;
/** The road out of the city leaves the map here, and its kerbs run on in the next place. */
const EDGE_X = 239;

const ends = [], jumps = [], cells = new Map();
const dents = [];
const DENT = .8, BACK = .35, NEAR = 8;
const cell = (x, z) => `${Math.round(x / CELL)},${Math.round(z / CELL)}`;
for (const pack of packs) {
  const grade = new m.TownGrade(pack);
  for (const tile of pack.tiles.values()) for (const kerb of tile.outline?.[pack.level]?.kerbs ?? []) {
    const line = m.kerbPoints(kerb).map(p => ({ ...p, y: p.kept ? p.near : grade.at(p.x, p.z, p.near) }));
    line.slice(1).forEach((p, k) => {
      const run = Math.hypot(p.x - line[k].x, p.z - line[k].z), rise = Math.abs(p.y - line[k].y);
      if (rise > JUMP_M && rise > run * SLOPE) jumps.push([p.x, p.z, rise, run, pack.level]);
    });
    dents.push(...bends(line, pack.level));
    const first = line[0], last = line[line.length - 1];
    if (Math.hypot(first.x - last.x, first.z - last.z) < .02) continue;
    for (const p of [first, last]) {
      ends.push(p);
      const id = cell(p.x, p.z);
      cells.set(id, [...cells.get(id) ?? [], p]);
    }
  }
}

/** Where the metre before and the metre after a point differ in direction by more than DENT, and turn back close by. */
function bends(line, level) {
  const spots = [], run = [0];
  line.slice(1).forEach((p, k) => run.push(run[k] + Math.hypot(p.x - line[k].x, p.z - line[k].z)));
  let k = 1;
  const at = s => {
    while (k > 1 && run[k - 1] > s) k--;
    while (k < line.length - 1 && run[k] < s) k++;
    const t = (s - run[k - 1]) / Math.max(run[k] - run[k - 1], 1e-6), a = line[k - 1], b = line[k];
    return [a.x + t * (b.x - a.x), a.z + t * (b.z - a.z)];
  };
  for (let s = 1; s <= run[run.length - 1] - 1; s += .5) {
    const [a, b, c] = [at(s - 1), at(s), at(s + 1)], ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1];
    spots.push([b[0], b[1], Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz), level]);
  }
  return spots.filter(([, , turn], i) => Math.abs(turn) > DENT && spots.slice(Math.max(0, i - NEAR), i + NEAR + 1).some(o => o[2] * -Math.sign(turn) > BACK));
}

function meeting(p) {
  const u = Math.round(p.x / CELL), v = Math.round(p.z / CELL), found = [];
  for (let i = u - 1; i <= u + 1; i++) for (let j = v - 1; j <= v + 1; j++) {
    for (const q of cells.get(`${i},${j}`) ?? []) if (q !== p && Math.hypot(p.x - q.x, p.z - q.z) < MET_M && Math.abs(p.y - q.y) < APART_M) found.push(q);
  }
  return found;
}

const loose = [], steps = [];
for (const p of ends) {
  const others = meeting(p), step = Math.min(...others.map(q => Math.abs(p.y - q.y)));
  if (!others.length && p.x < EDGE_X) loose.push([p.x, p.z, p.y]);
  else if (others.length && step > STEP_M) steps.push([p.x, p.z, step]);
}
for (const [name, found] of Object.entries({ 'loose ends': loose, 'steps between two kerbs': steps, 'jumps along a kerb': jumps, dents })) {
  console.log(`${found.length} ${name}`);
  for (const hit of found.sort((a, b) => b[2] - a[2]).slice(0, +(process.argv[2] ?? 12))) console.log('  ' + hit.map(v => +v.toFixed(2)).join(' '));
}
process.exitCode = +!!(loose.length + steps.length + jumps.length);
