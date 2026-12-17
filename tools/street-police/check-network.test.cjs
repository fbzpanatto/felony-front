const { test } = require('node:test');
const assert = require('node:assert/strict');
const check = require('./check-network.cjs');

function lane(id, ...succ) {
  return { id, edgeId: 'road', length: 10, xs: [0, 0], zs: [0, 0], ys: [0, 0], angle: [0, 0], succ };
}

test('checks directed access even when every road still has an exit', () => {
  const paths = [lane(0,1), lane(1,0,2), lane(2,3), lane(3,2,0)];
  const run = () => check(paths, 4, new Set([0,1,2,3]), 0);
  run();
  paths[1] = lane(1,0);
  assert.throws(run, /Unreachable/);
  paths[1] = lane(1,0,2);
  paths[3] = lane(3,2);
  assert.throws(run, /Cannot reach/);
});

test('rejects inactive exits, broken pavement and a rotated connector', () => {
  const paths = [lane(0,1), lane(1,0), lane(2)];
  const run = () => check(paths, 3, new Set([0,1]), 0);
  run();
  paths[1] = lane(1,2);
  assert.throws(run, /Inactive/);
  paths[1] = lane(1,0);
  paths[1].ys[0] = 1;
  assert.throws(run, /Discontinuous/);
  paths[1].ys[0] = 0;
  paths[1].angle[0] = Math.PI/12;
  assert.throws(run, /Heading/);
});

test('accepts a widening only beside a reachable parallel lane', () => {
  const paths = [lane(0,1), lane(1,0), lane(2,3), lane(3,0)];
  paths[0].laneSlot = { fromLeft: 0, count: 2 };
  paths[2].laneSlot = { fromLeft: 1, count: 2 };
  paths[2].xs[0] = 6;
  const run = () => check(paths, 0, new Set([0,1,2,3]), 0, 6);
  run();
  paths[2].xs[0] = 60;
  assert.throws(run, /Unreachable/);
});
