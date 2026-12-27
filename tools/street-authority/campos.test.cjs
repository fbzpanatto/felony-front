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
    { id: '13:-133:48:3', x: 2318.535, z: -46884.252, y: 1131.043, angle: -.315, speed: 6, type: 'sedan' },
    { id: '13:-133:48:2', x: 2429.886, z: -47035.113, y: 1127.344, angle: -.873289, speed: 6, type: 'truck' },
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
    const truck = { id: '13:-133:697:0', x, z, y, angle, speed: 0 };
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
    ['13:-133:1641:1', 6806.560, 1072.691, -46247.552, -2.391630, -.11516],
    ['13:-133:2140:2', 7877.858, 1017.338, -47846.629, 2.896970, -.10673],
  ]) {
    const truck = { id, x, y, z, angle, speed: 0 };
    const [body] = await ask('validateTraffic', truck, 10, [truck], []);
    assert.equal(body?.type, 'truck');
    assert.ok(Math.abs(body.grade - slope) < .001);
    assert.ok(Math.abs(body.y - y) < .001);
  }
  for (const [id, x, y, z, angle, rear] of [
    ['13:-133:1131:3', 6082.761, 1042.463, -45493.795, 1.981547, 1041.014],
    ['13:-133:2493:6', 8792.487, 1052.523, -47804.630, 1.072347, 1051.644],
  ]) {
    const semi = { id, x, y, z, angle, trailerAngle: angle, speed: 0 };
    const [car] = await ask('validateTraffic', semi, 10, [semi], []);
    assert.equal(car?.type, 'semi');
    assert.ok(Math.abs(car.trailer.y - 5 * car.trailer.grade - rear) < .02);
    const [invalid] = await ask('validateTraffic', semi, 10, [{ ...semi, trailerAngle: angle + 2 }], []);
    assert.equal(invalid.trailer, undefined);
  }
  // A longer branch reaches this lane first but only the shorter branch fits the distance budget.
  const alternate = { id: '13:-133:685:0', x: 5558.731, z: -46617.55, y: 996.822, angle: .67949, speed: 0 };
  const fork = await ask('inspectTraffic', alternate, 10.58, [alternate], [], alternate.id);
  assert.equal(fork.accepted[0]?.id, alternate.id, fork.reason);
  // Two turns overlap here. Only one of them can accommodate this truck.
  const approach = { id: '13:-133:48:2', x: 2105.821493, z: -47284.401526, y: 1090.173, angle: -2.884894, speed: 12 };
  const entry = await ask('inspectTraffic', approach, 60, [approach], [], approach.id);
  assert.equal(entry.accepted[0]?.type, 'truck', entry.reason);
  const moving = { ...approach, x: 2104.602828, z: -47289.044247, y: 1090.162 };
  const continued = await ask('inspectTraffic', moving, 60.4, [moving], entry.accepted, moving.id);
  assert.equal(continued.accepted[0]?.firstSeen, 60);
  assert.ok(await ask('stickerId', 'truck', continued.accepted[0].livery));
  const unreachable = { ...alternate, id: '13:-133:685:2' };
  const blocked = await ask('inspectTraffic', unreachable, 10.58, [unreachable], [], unreachable.id);
  assert.equal(blocked.reason, 'RUA_CARRO_ROTA');
  assert.deepEqual(blocked.accepted, []);
  const stale = { id: '13:-133:930:7', x: 6053.519, y: 979.57, z: -47715.395, angle: 2.588527, speed: 0 };
  assert.deepEqual(await ask('validateTraffic', spawn, 0, [stale], []), []);
  const car = { id: '13:-133:888:6', x: 6056.818, y: 979.602, z: -47719.633, angle: 2.591841, speed: 0 };
  const old = { ...car, id: '13:-133:896:6' };
  const invalid = await ask('inspectTraffic', spawn, 0, [old], [], old.id);
  assert.equal(invalid.reason, 'RUA_CARRO_ORIGEM');
  assert.deepEqual(invalid.accepted, []);
  const source = require('node:fs').readFileSync(path.resolve(__dirname, '../../src/app/services/game/street-version.ts'), 'utf8');
  assert.match(invalid.version, /^[a-f0-9]{24}$/);
  assert.ok(source.includes(invalid.version));
  // Bus origins on the six Capivari approaches, sampled from the client lane graph.
  for (const [id, x, y, z, angle] of [
    ['13:-133:1990:0', 7770.308, 971.568, -48595.719, -1.032801],
    ['13:-133:2098:2', 7793.336, 971.977, -48327.387, 2.977759],
    ['13:-133:2321:1', 7982.072, 975.000, -48479.579, -0.080305],
    ['13:-133:2255:1', 8386.580, 976.492, -48753.342, 0.916849],
    ['13:-133:2265:0', 7895.323, 967.653, -48627.350, -2.563552],
    ['13:-133:2277:0', 7976.730, 967.514, -48754.596, 2.871602],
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
