const assert = require('node:assert/strict');

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function summary({ gpu, sectors, rows }) {
  assert.equal(rows.length, 12);
  for (const { base, test } of rows) {
    assert.equal(base.length, test.length);
    test.forEach((frame, k) => {
      assert(frame.calls <= base[k].calls);
      assert(frame.triangles <= base[k].triangles);
    });
  }
  if (rows[0].test[0].levels) {
    assert([0, 1, 2].every(j => rows.some(r => r.test[0].levels.levels[j] > 0)));
    console.table(rows.map(({ i, test, near, far }) => {
      const { levels, total, bands, saved, remaining } = test[0].levels;
      assert.equal(far + near[0] + near[1] + near[2], 0);
      assert(remaining >= 0);
      const retained = levels.reduce((a, b) => a + b, 0);
      assert.equal(bands.reduce((n, pair) => n + pair[0], 0), total);
      assert.equal(bands.reduce((n, pair) => n + pair[1], 0), retained);
      return { i, total, retained, levels: levels.join('/'), saved, remaining };
    }));
  } else {
    assert([0, 1, 2].every((j) => rows.some((r) => r.near[j] > 0)));
    assert(rows.some((r) => r.far > 0));
  }
  if (rows[0].test[0].trees) {
    const views = rows.map(({ i, base, test, near, far, ground }) => {
      const { retained, omitted, extraTriangles, extraCalls } = test[0].trees;
      assert.equal(near[0] + near[1] + near[2], retained);
      assert.equal(ground.reduce((a, b) => a + b, 0), far);
      return {
        i,
        placements: retained + omitted,
        retained,
        projectedTriangles: base[0].triangles + extraTriangles,
        projectedCalls: base[0].calls + extraCalls,
      };
    });
    console.table(views);
  }
  console.log(gpu, sectors, 'sectors');
  const groups = ['Iso', 'Drift', 'Third person', 'All'];
  console.table(
    groups.flatMap((camera, i) => {
      const views = i === 3 ? rows : rows.slice(4 * i, 4 * i + 4);
      return ['base', 'test'].map((variant) => {
        const frames = views.flatMap((view) => view[variant]);
        const mean = (key) => frames.reduce((sum, f) => sum + f[key], 0) / frames.length;
        return {
          camera,
          variant,
          avgCalls: +mean('calls').toFixed(1),
          avgTriangles: Math.round(mean('triangles')),
          medianMs: +median(frames.map((f) => f.ms)).toFixed(1),
        };
      });
    })
  );
}

module.exports = summary;
if (require.main === module) summary(require(process.argv[2] || '../out/impostors-live/result.json'));
