const assert = require('node:assert/strict');
const { driftAttempt } = require('../../../felony-backend/src/interfaces/drift.schemas.ts');
const { VEHICLE_SPECS } = require('../../../felony-backend/src/seed/catalog.data.ts');
const { replay } = require('../../../felony-backend/src/services/drift-replay.ts');
const recordings = ['sp123', 'haruna', 'rastro', 'fafe', 'interlagos'].flatMap(track => require(`./${track}-recordings.json`));

async function check() {
  const courses = new Set(recordings.map(({ body }) => body.track + '/' + body.direction));
  assert.deepEqual([...courses].sort(), ['fafe/down', 'haruna/down', 'haruna/up', 'interlagos/down', 'rastro/down', 'rastro/up', 'sp123/down', 'sp123/up']);
  for (const recording of recordings) {
    const body = driftAttempt.parse(recording.body);
    const v = VEHICLE_SPECS.find(spec => spec.type === body.carId);
    assert(v);
    const vehicle = {
      type: v.type, max_speed: v.maxSpeed, accel: v.accel, mass: v.mass, hp: v.hp,
      len: v.len, wid: v.wid, hgt: v.hgt, cls_code: v.cls, brake: v.brake, grip: v.grip,
      steer_rate: v.steerRate, steer_max: v.steerMax, drift_grip: v.driftGrip,
      offroad_mult: v.offroadMult, max_lateral_g: v.maxLateralG,
      drivetrain: v.drivetrain ?? null, power_oversteer: v.powerOversteer ?? 0,
    };
    const { trajectory, ...result } = await replay(body, vehicle);
    const { GhostTrack } = require('../../src/app/services/challenges/ghost-track.ts');
    const track = new GhostTrack(trajectory.buffer, result.timeMs);
    // A circuit ghost is its best lap: GhostTrack already ties those ticks to timeMs.
    if (body.track !== 'interlagos') assert.equal(track.ticks, body.inputs.length);
    const pose = new Float32Array(6);
    track.sample(0, pose);
    const start = pose.slice();
    // A lap ends where it started: check a circuit ghost half way round instead.
    track.sample(body.track === 'interlagos' ? track.ticks / 2 : track.ticks, pose);
    assert.ok(Math.hypot(start[0] - pose[0], start[1] - pose[1], start[2] - pose[2]) > 100);
    console.log('Ghost bytes', trajectory.byteLength);
    assert.deepEqual(result, recording.expected);
    const incomplete = driftAttempt.parse({ ...body, inputs: body.inputs.slice(0, -1) });
    await assert.rejects(replay(incomplete, vehicle), { statusCode: 422, codigo: 'DRIFT_INVALID' });
    console.log(body.track, body.direction, body.inputs.length, result);
  }
}

check().catch(error => { console.error(error); process.exitCode = 1; });
