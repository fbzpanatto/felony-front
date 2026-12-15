const assert = require('node:assert/strict');
const { once } = require('node:events');
const path = require('node:path');
const test = require('node:test');
const { Worker } = require('node:worker_threads');

test('Campos spawn, service respawns and traffic observations agree at road height', async t => {
  const worker = new Worker(path.resolve(process.env.STREET_WORLD || '../felony-backend/runtime/street-world.cjs'));
  t.after(() => worker.terminate());
  let id = 0;
  async function ask(method, ...args) {
    worker.postMessage({ id: ++id, method, args });
    const [reply] = await once(worker, 'message');
    assert.ifError(reply.error);
    return reply.result;
  }
  const spawn = await ask('spawn');
  assert.deepEqual(await ask('homes'), [spawn]);
  assert.equal(spawn.y, 979.605);
  assert.equal(await ask('homeForChunk', 25, 0), null);
  assert.equal((await ask('homeForChunk', 100, -600)).y, 969.883);
  assert.equal((await ask('homeForChunk', 87, -613)).y, 974.94);
  assert.equal(await ask('movementClear', [[{ x: 34, z: -1643 }, { x: 34, z: -1638 }]]), false);
  assert.equal(await ask('movementClear', [[{ x: -1765, z: -1456.27 }, { x: -1757, z: -1456.27 }]]), false);
  const stale = { id: '13:-133:967:7', x: 6053.519, y: 979.57, z: -47715.395, angle: 2.588527, speed: 0 };
  assert.deepEqual(await ask('validateTraffic', spawn, 0, [stale], []), []);
  const car = { id: '13:-133:933:6', x: 6056.818, y: 979.602, z: -47719.633, angle: 2.591841, speed: 0 };
  const first = await ask('validateTraffic', spawn, 0, [car], []);
  assert.deepEqual(first.map(c => c.id), [car.id]);
  const next = await ask('validateTraffic', spawn, 1, [car], first);
  assert.deepEqual(next.map(c => c.id), [car.id]);
  const offRoad = { ...car, y: 0 };
  assert.deepEqual(await ask('validateTraffic', spawn, 0, [offRoad], []), []);
  assert.deepEqual(await ask('validateTraffic', spawn, 1, [offRoad], first), []);
  const safe = await ask('homeForChunk', 87, -613);
  const chunk = { cx: 87, cy: -613 };
  assert.equal(await ask('canRespawn', spawn, null), true);
  assert.equal(await ask('canRespawn', spawn, chunk), false);
  assert.equal(await ask('canRespawn', safe, chunk), true);
  assert.equal(await ask('canRespawn', safe, null), false);
  assert.equal(await ask('canRespawn', { ...safe, y: safe.y + 1.51 }, chunk), false);
  assert.equal(await ask('canRespawn', { ...safe, x: safe.x + 6.5 }, chunk), false);
  assert.equal(await ask('canRespawn', await ask('homeForChunk', 100, -600), { cx: 100, cy: -600 }), true);
  assert.equal(await ask('canDeposit', spawn), true);
  assert.equal(await ask('canDeposit', safe), true);
  assert.equal(await ask('canDeposit', { ...safe, y: 0 }), false);
  assert.equal(await ask('canDeposit', { ...safe, x: safe.x + 20 }), false);
  assert.equal(await ask('canDeposit', await ask('homeForChunk', 100, -600)), false);
});
