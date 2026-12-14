const assert = require('node:assert/strict');

module.exports = function checkGrade(pack, tiles) {
  const changes = [];
  function height(x, z) {
    const tile = pack.tile(Math.round(x / 480), Math.round(z / 360));
    return tile ? pack.height(tile, x, z) : NaN;
  }
  for (const tile of tiles) {
    for (const [, , , x, , z, u, , w] of tile.roads) {
      const length = Math.hypot(u - x, w - z);
      if (length < 500) continue;
      const dx = (u - x) / length, dz = (w - z) / length;
      for (const offset of [-2.4, 0, 2.4]) {
        const a = x / 100 + dz * offset, b = z / 100 - dx * offset;
        const back = height(a - 2 * dx, b - 2 * dz), front = height(a + 2 * dx, b + 2 * dz);
        if (!Number.isFinite(back + front)) continue;
        changes.push(Math.abs(front - 2 * height(a, b) + back) / 2);
      }
    }
  }
  changes.sort((a, b) => a - b);
  const p95 = changes[Math.floor(changes.length * .95)];
  console.log('95th percentile grade change over 4 m', p95);
  assert(p95 < .03, 'Abrupt grade changes at street samples');
};
