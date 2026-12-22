const assert = require('node:assert/strict');
const { once } = require('node:events');
const path = require('node:path');
const test = require('node:test');
const { Worker } = require('node:worker_threads');

test('São Paulo traffic is accepted on its streets and keeps to its viaduct deck', async t => {
  const worker = new Worker(path.resolve(process.env.STREET_WORLD || '../felony-backend/runtime/street-world.cjs'));
  t.after(() => worker.terminate());
  let id = 0;
  async function inspect(car, time) {
    const observation = { speed: 6, ...car };
    worker.postMessage({ id: ++id, method: 'inspectTraffic', args: [observation, time, [observation], [], car.id] });
    const [reply] = await once(worker, 'message');
    assert.ifError(reply.error);
    return reply.result;
  }
  const street = { id: '-9:9:31:0', x: -6317.46, z: -1902.23, y: 3.8, angle: -1.725 };
  const deck = { id: '-9:9:752:0', x: -5569.3, z: 120.79, y: 32.2, angle: 1.439 };
  for (const car of [street, deck]) {
    const { accepted, reason } = await inspect(car, 15);
    assert.equal(accepted.length, 1, reason);
  }
  assert.deepEqual((await inspect({ ...deck, y: 19.3 }, 15)).accepted, []);
});
