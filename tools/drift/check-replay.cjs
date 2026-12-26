const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { driftAttempt, driftLap } = require('../../../felony-backend/src/interfaces/drift.schemas.ts');
const { VEHICLE_SPECS } = require('../../../felony-backend/src/seed/catalog.data.ts');
const { checkLap } = require('../../../felony-backend/src/services/drift-laps.ts');
const { replay } = require('../../../felony-backend/src/services/drift-replay.ts');
const { GhostTrack } = require('../../src/app/services/challenges/ghost-track.ts');
const recordings = ['sp123', 'haruna', 'rastro', 'fafe'].flatMap(track => require(`./${track}-recordings.json`));
const circuit = require('./interlagos-recordings.json');
const race = require('./race-recording.json');

function vehicleRow(carId) {
  const v = VEHICLE_SPECS.find(spec => spec.type === carId);
  assert(v);
  return {
    type: v.type, max_speed: v.maxSpeed, accel: v.accel, mass: v.mass, hp: v.hp,
    len: v.len, wid: v.wid, hgt: v.hgt, cls_code: v.cls, brake: v.brake, grip: v.grip,
    steer_rate: v.steerRate, steer_max: v.steerMax, drift_grip: v.driftGrip,
    offroad_mult: v.offroadMult, max_lateral_g: v.maxLateralG,
    drivetrain: v.drivetrain ?? null, power_oversteer: v.powerOversteer ?? 0,
  };
}

/** Distance between the start of a ghost and its pose at `part` of the way. */
function ghostSpan(track, part) {
  const pose = new Float32Array(6);
  track.sample(0, pose);
  const start = pose.slice();
  track.sample(track.ticks * part, pose);
  return Math.hypot(start[0] - pose[0], start[1] - pose[1], start[2] - pose[2]);
}

async function checkRuns() {
  const courses = new Set(recordings.map(({ body }) => body.track + '/' + body.direction));
  assert.deepEqual([...courses].sort(), ['fafe/down', 'haruna/down', 'haruna/up', 'rastro/down', 'rastro/up', 'sp123/down', 'sp123/up']);
  for (const recording of recordings) {
    const body = driftAttempt.parse(recording.body), vehicle = vehicleRow(body.carId);
    const { trajectory, ...result } = await replay(body, vehicle);
    const track = new GhostTrack(trajectory.buffer, result.timeMs);
    assert.equal(track.ticks, body.inputs.length);
    assert.ok(ghostSpan(track, 1) > 100);
    console.log('Ghost bytes', trajectory.byteLength);
    assert.deepEqual(result, recording.expected);
    const incomplete = driftAttempt.parse({ ...body, inputs: body.inputs.slice(0, -1) });
    await assert.rejects(replay(incomplete, vehicle), { statusCode: 422, codigo: 'DRIFT_INVALID' });
    console.log(body.track, body.direction, body.inputs.length, result);
  }
}

async function checkCircuit() {
  assert.ok(circuit.length);
  for (const { body, laps, expected, grid } of circuit) {
    const vehicle = vehicleRow(body.carId), user = randomUUID();
    const lap = (session, i, inputs = laps[i]) =>
      checkLap(user, driftLap.parse({ ...body, session, lap: i + 1, inputs, ...(grid && { race: 1 }) }), vehicle, grid);
    const session = randomUUID();
    await assert.rejects(lap(session, 1), { statusCode: 409, codigo: 'DRIFT_SESSION' });
    for (const [i, wanted] of expected.entries()) {
      const { trajectory, ...result } = await lap(session, i);
      assert.deepEqual(result, wanted);
      assert.equal(trajectory !== null, wanted.valid);
      if (!trajectory) continue;
      const track = new GhostTrack(new Uint8Array(trajectory).buffer, result.ms);
      // A lap ends where it started: check its ghost half way round instead.
      assert.ok(ghostSpan(track, .5) > 100);
      if (!grid || i) assert.ok(ghostSpan(track, 1) < 5);
      assert.deepEqual(await lap(session, i), { trajectory, ...result });
      console.log('interlagos', body.carId, grid ? 'race lap' : 'lap', i + 1, result.ms, 'ghost bytes', trajectory.byteLength);
    }
    if (grid) continue;
    const other = circuit.find(run => run.body.carId !== body.carId).body.carId, swap = randomUUID();
    await lap(swap, 0);
    await assert.rejects(checkLap(user, driftLap.parse({ ...body, carId: other, session: swap, lap: 2, inputs: laps[1] }), vehicleRow(other)),
      { statusCode: 422, codigo: 'DRIFT_INVALID' });
    const cut = randomUUID();
    await assert.rejects(lap(cut, 0, laps[0].slice(0, -1)), { statusCode: 422, codigo: 'DRIFT_INVALID' });
    await assert.rejects(lap(cut, 1), { statusCode: 409, codigo: 'DRIFT_SESSION' });
    await assert.rejects(lap(randomUUID(), 0, laps[0] + 'B'), { statusCode: 422, codigo: 'DRIFT_INVALID' });
  }
}

async function checkRace() {
  const body = driftAttempt.parse({ ...race.body, race: 1 }), vehicle = vehicleRow(body.carId);
  const [{ trajectory, ...result }, centred] = await Promise.all([replay(body, vehicle, race.grid), replay(body, vehicle).catch(error => error.codigo)]);
  assert.deepEqual(result, race.expected);
  assert.notDeepEqual({ score: centred.score, timeMs: centred.timeMs }, race.expected, 'the start place changes the run');
  console.log('race', body.track, result.timeMs, 'ghost bytes', trajectory.byteLength);
}

Promise.all([checkRuns(), checkCircuit(), checkRace()]).catch(error => { console.error(error); process.exitCode = 1; });
