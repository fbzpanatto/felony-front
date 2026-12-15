const assert = require('node:assert/strict');
const test = require('node:test');
const { once } = require('node:events');
const { Worker } = require('node:worker_threads');
const path = require('node:path');

test('SP-123 keeps a vehicle from the portal through the next bend', async t => {
  const worker = new Worker(path.resolve(process.env.STREET_WORLD || '../felony-backend/runtime/street-world.cjs'));
  t.after(() => worker.terminate());
  const start = { id: '10:-90:0:0', x: 4932.97, z: -32236.86, y: -0.04, angle: Math.PI, speed: 0 };
  const bend = { ...start, x: 4068.92, z: -32748.82, y: 27.86, angle: -1.87 };
  const validate = async (car, seconds, previous = []) => {
    worker.postMessage({ id: seconds, method: 'validateTraffic', args: [car, seconds, [car], previous] });
    const [{ result, error }] = await once(worker, 'message');
    if (error) throw new Error(error);
    return result;
  };
  assert.equal((await validate(start, 1)).length, 1);
  assert.deepEqual(await validate(bend, 1), []);
  assert.deepEqual(await validate({ ...bend, y: 0 }, 100), []);
  assert.deepEqual(await validate({ ...bend, id: '10:-90:0:999' }, 100), []);
  const first = await validate(bend, 100);
  assert.equal(first.length, 1);
  const [confirmed] = await validate(bend, 100.4, first);
  assert.equal(confirmed.firstSeen, 100);
});
