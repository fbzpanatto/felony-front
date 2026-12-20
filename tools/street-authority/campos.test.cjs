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
  assert.equal(await ask('movementClear', [[{ x: 34, z: -1643 }, { x: 34, z: -1638 }]]), true);
  assert.equal(await ask('movementClear', [[{ x: -1765, z: -1456.27 }, { x: -1757, z: -1456.27 }]]), false);
  for (const vehicle of [
    { id: '13:-133:35:4', x: 2318.535, z: -46884.252, y: 1131.043, angle: -.315, speed: 6, type: 'sedan' },
    { id: '13:-133:48:2', x: 2394.039, z: -47155.494, y: 1114.959, angle: 1.912, speed: 6, type: 'truck' },
  ]) {
    const { type, ...observation } = vehicle;
    const inspect = (time, history) => ask('inspectTraffic', observation, time, [observation], history, vehicle.id);
    assert.deepEqual((await inspect(0, [])).accepted, []);
    const first = await inspect(15, []);
    assert.equal(first.accepted[0]?.type, type, first.reason);
    const next = await inspect(15.4, first.accepted);
    assert.equal(next.accepted[0]?.firstSeen, 15);
    if (type === 'truck') assert.ok(await ask('stickerId', type, next.accepted[0].livery));
  }
  for (const [x,z,y,angle] of [[5558.748,-46861.903,982.851,1.744],[5612.221,-46877.224,982.383,-1.399]]) {
    const truck = { id: '13:-133:486:1', x, z, y, angle, speed: 0 };
    const first = await ask('inspectTraffic', truck, 60, [truck], [], truck.id);
    assert.equal(first.accepted[0]?.type, 'truck', first.reason);
    const next = await ask('inspectTraffic', truck, 60.4, [truck], first.accepted, truck.id);
    assert.equal(next.accepted[0]?.firstSeen, 60, next.reason);
    assert.ok(await ask('stickerId', 'truck', next.accepted[0].livery));
    const wrongLevel = { ...truck, y: y + 6 };
    assert.deepEqual(await ask('validateTraffic', wrongLevel, 60, [wrongLevel], []), []);
  }
  for (const [id, type] of [['8:-126:1:5', 'pickup'], ['8:-126:0:9', 'truck']]) {
    const turn = { id, x: 3811.86, z: -45491.91, y: 985, speed: 0, angle: .32 };
    const first = await ask('inspectTraffic', turn, 60, [turn], [], id);
    assert.equal(first.accepted[0]?.type, type, first.reason);
    const next = await ask('inspectTraffic', turn, 60.4, [turn], first.accepted, id);
    assert.equal(next.accepted[0]?.firstSeen, 60, next.reason);
    if (type === 'truck') assert.ok(await ask('stickerId', type, next.accepted[0].livery));
    const wrongLevel = { ...turn, y: 0 };
    assert.deepEqual(await ask('validateTraffic', wrongLevel, 60, [wrongLevel], []), []);
  }
  for (const [id, x, y, z, angle, slope] of [
    ['13:-133:1175:2', 6036.574, 1033.815, -45445.667, 2.805296, .12152],
    ['13:-133:2319:13', 7821.920, 993.429, -47946.407, 3.133102, -.12213],
  ]) {
    const truck = { id, x, y, z, angle, speed: 0 };
    const [body] = await ask('validateTraffic', truck, 10, [truck], []);
    assert.equal(body?.type, 'truck');
    assert.ok(Math.abs(body.grade - slope) < .001);
    assert.ok(Math.abs(body.y - y) < .001);
  }
  for (const [id, x, y, z, angle, rear] of [
    ['13:-133:1175:3', 6061.948, 1039.448, -45481.994, 2.287095, 1037.998],
    ['13:-133:2693:1', 8691.558, 1046.964, -48030.389, -2.166179, 1048.427],
  ]) {
    const semi = { id, x, y, z, angle, trailerAngle: angle, speed: 0 };
    const [car] = await ask('validateTraffic', semi, 10, [semi], []);
    assert.equal(car?.type, 'semi');
    assert.ok(Math.abs(car.trailer.y - 5 * car.trailer.grade - rear) < .02);
    const [invalid] = await ask('validateTraffic', semi, 10, [{ ...semi, trailerAngle: angle + 2 }], []);
    assert.equal(invalid.trailer, undefined);
  }
  // A longer branch reaches lane 974 first but only the shorter branch fits the distance budget.
  const alternate = { id: '13:-133:720:0', x: 5558.731, z: -46617.55, y: 996.822, angle: .67949, speed: 0 };
  const fork = await ask('inspectTraffic', alternate, 10.58, [alternate], [], alternate.id);
  assert.equal(fork.accepted[0]?.id, alternate.id, fork.reason);
  // Turns 2799 and 2800 overlap here. Only 2799 can accommodate this truck.
  const approach = { id: '13:-133:50:2', x: 2105.821493, z: -47284.401526, y: 1090.173, angle: -2.884894, speed: 12 };
  const entry = await ask('inspectTraffic', approach, 60, [approach], [], approach.id);
  assert.equal(entry.accepted[0]?.type, 'truck', entry.reason);
  const moving = { ...approach, x: 2104.602828, z: -47289.044247, y: 1090.162 };
  const continued = await ask('inspectTraffic', moving, 60.4, [moving], entry.accepted, moving.id);
  assert.equal(continued.accepted[0]?.firstSeen, 60);
  assert.ok(await ask('stickerId', 'truck', continued.accepted[0].livery));
  const unreachable = { id: '13:-133:48:2', x: 2318.535, z: -46884.252, y: 1131.043, angle: -.315, speed: 6 };
  const blocked = await ask('inspectTraffic', unreachable, 15, [unreachable], [], unreachable.id);
  assert.equal(blocked.reason, 'RUA_CARRO_ROTA');
  assert.deepEqual(blocked.accepted, []);
  const stale = { id: '13:-133:967:7', x: 6053.519, y: 979.57, z: -47715.395, angle: 2.588527, speed: 0 };
  assert.deepEqual(await ask('validateTraffic', spawn, 0, [stale], []), []);
  const car = { id: '13:-133:929:6', x: 6056.818, y: 979.602, z: -47719.633, angle: 2.591841, speed: 0 };
  const old = { ...car, id: '13:-133:933:6' };
  const invalid = await ask('inspectTraffic', spawn, 0, [old], [], old.id);
  assert.equal(invalid.reason, 'RUA_CARRO_ORIGEM');
  assert.deepEqual(invalid.accepted, []);
  const source = require('node:fs').readFileSync(path.resolve(__dirname, '../../src/app/services/game/street-version.ts'), 'utf8');
  assert.match(invalid.version, /^[a-f0-9]{24}$/);
  assert.ok(source.includes(invalid.version));
  // Bus origins on the six Capivari approaches, sampled from the client lane graph.
  for (const [id, x, y, z, angle] of [
    ['13:-133:2384:3', 7923.684, 967.386, -48818.355, -1.292012],
    ['13:-133:2244:2', 7795.661, 972.436, -48341.655, 2.985848],
    ['13:-133:2491:0', 8011.760, 981.142, -48528.399, -0.755174],
    ['13:-133:2490:1', 8405.790, 977.532, -48703.413, 2.501224],
    ['13:-133:2408:0', 8252.431, 968.330, -48845.111, 0.992241],
    ['13:-133:2467:2', 8218.573, 967.667, -48829.498, 2.543104],
  ]) {
    const bus = { id, x, y, z, angle, speed: 0 };
    const first = await ask('inspectTraffic', bus, 0, [bus], [], id);
    const enter = await ask('inspectTraffic', bus, .4, [bus], first.accepted, id);
    assert.equal(enter.version, invalid.version);
    assert.equal(first.accepted[0]?.id, id, first.reason);
    assert.equal(enter.accepted[0]?.id, id, enter.reason);
    assert.equal(enter.accepted[0]?.type, 'bus', enter.reason);
    assert.equal(enter.accepted[0].firstSeen, 0);
  }
  const first = await ask('validateTraffic', spawn, 0, [car], []);
  assert.deepEqual(first.map(c => c.id), [car.id]);
  const next = await ask('validateTraffic', spawn, 1, [car], first);
  assert.deepEqual(next.map(c => c.id), [car.id]);
  assert.equal(next[0].firstSeen, 0);
  const reset = await ask('validateTraffic', spawn, 1, [car], [{ ...first[0], version: 'old' }]);
  assert.equal(reset[0].firstSeen, 1);
  const slope = await ask('validateTraffic', spawn, 1, [{ ...car, y: car.y + 1.51 }], first);
  assert.equal(slope[0]?.y, first[0].y);
  const above = await ask('inspectTraffic', spawn, 1, [{ ...car, y: car.y + 2 }], first, car.id);
  assert.equal(above.reason, 'RUA_CARRO_ALTURA');
  assert.deepEqual(above.accepted, []);
  const wrongDeck = await ask('inspectTraffic', spawn, 1, [{ ...car, y: car.y + 4 }], first, car.id);
  assert.deepEqual(wrongDeck.accepted, []);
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
