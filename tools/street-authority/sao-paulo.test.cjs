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
  const street = { id: '-9:9:33:0', x: -6317.46, z: -1902.23, y: 3.8, angle: -1.725 };
  const deck = { id: '-9:9:777:0', x: -5568.75, z: 122.02, y: 28.8, angle: 1.37 };
  for (const car of [street, deck]) {
    const { accepted, reason } = await inspect(car, 15);
    assert.equal(accepted.length, 1, reason);
  }
  assert.deepEqual((await inspect({ ...deck, y: 19.8 }, 15)).accepted, []);
});
