const assert = require('node:assert/strict');
const { driftAttempt } = require('../../../felony-backend/src/interfaces/drift.schemas.ts');
const { VEHICLE_SPECS } = require('../../../felony-backend/src/seed/catalog.data.ts');
const { replay } = require('../../../felony-backend/src/services/drift-replay.ts');
const recordings = require('./sp123-recordings.json');

async function check() {
  assert.deepEqual(recordings.map(r => r.body.direction).sort(), ['down','up']);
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
    const result = await replay(body, vehicle);
    assert.deepEqual(result, recording.expected);
    const incomplete = driftAttempt.parse({ ...body, inputs: body.inputs.slice(0, -1) });
    await assert.rejects(replay(incomplete, vehicle), { statusCode: 422, codigo: 'DRIFT_INVALID' });
    console.log(body.direction, body.inputs.length, result);
  }
}

check().catch(error => { console.error(error); process.exitCode = 1; });
