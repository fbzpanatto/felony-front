const assert = require('node:assert/strict');
const { once } = require('node:events');
const path = require('node:path');
const test = require('node:test');
const { Worker } = require('node:worker_threads');

test('São Paulo traffic is accepted on its streets and keeps to its viaduct deck', async t => {
  const worker = new Worker(path.resolve(process.env.STREET_WORLD || '../felony-backend/runtime/street-world.cjs'));
  t.after(() => worker.terminate());
  let id = 0;
  async function ask(method, ...args) {
    worker.postMessage({ id: ++id, method, args });
    const [reply] = await once(worker, 'message');
    assert.ifError(reply.error);
    return reply.result;
  }
  const inspect = (car, time) => {
    const observation = { speed: 6, ...car };
    return ask('inspectTraffic', observation, time, [observation], [], car.id);
  };
  const street = { id: '-9:9:33:0', x: -6317.46, z: -1902.23, y: 3.8, angle: -1.725 };
  const deck = { id: '-9:9:773:0', x: -5568.75, z: 122.02, y: 28.8, angle: 1.37 };
  // Two turns overlap here and the nearest one belongs to another approach.
  const overlapped = { id: '-9:9:5727:7', x: -2878.8, z: 2615.7, y: 37.91, angle: -.348 };
  for (const car of [street, deck, overlapped]) {
    const { accepted, reason } = await inspect(car, 15);
    assert.equal(accepted.length, 1, reason);
  }
  assert.deepEqual((await inspect({ ...deck, y: 19.8 }, 15)).accepted, []);
  // The buildings of the old city stood over this street.
  assert.equal(await ask('movementClear', [[{ x: -1919.92, z: -784.7 }, { x: -1926.35, z: -786.04 }]]), true);
});
