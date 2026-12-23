import { writeFileSync } from 'node:fs';
import { CONFIG } from '../../src/app/models/constants';
import { factorySpec } from '../../src/app/services/api/vehicle-spec';
import { challengeVehicleSpec } from '../../src/app/services/challenges/challenge-vehicle';
import { circuitRoute } from '../../src/app/services/challenges/circuit/circuit-track';
import { LapTimer, circuitTick } from '../../src/app/services/challenges/circuit/lap-timer';
import { RANK_LIMIT_MS } from '../../src/app/services/challenges/course';
import { driftBuild } from '../../src/app/services/challenges/drift-build';
import { DriftRun, buttons } from '../../src/app/services/challenges/drift-run';
import { interlagos } from './circuit-fixture';

const levels = { maxSpeed: 10, accel: 30, brake: 0, control: 60, hp: 0, mass: 0 };

const vehicles = ['bavarian', 'interceptor-c5', 'superbike'] as const;

function drive(carId: typeof vehicles[number]) {
  const route = circuitRoute(interlagos), { track } = route, n = track.x.length;
  const spec = challengeVehicleSpec(factorySpec(carId, CONFIG.VEHICLES[carId]), driftBuild(carId, levels));
  // One recording shifts by hand, so the replay check covers the shifter bits.
  const throttle = { linearity: 0, saturation: 100, ...(carId === 'superbike' && { manual: true }) };
  const run = new DriftRun(route, carId, spec, throttle);
  const timer = new LapTimer(interlagos.track.length, interlagos.track.start);
  const heading = (i: number) => Math.atan2(-track.nz[i], track.nx[i]);
  let inputs = '', shifted = false;
  while (!timer.done && run.timeMs < RANK_LIMIT_MS) {
    const { car } = run, at = track.locate(car.pos.x, car.pos.y)!;
    const ahead = (at.index + Math.max(4, Math.round(car.speed * .35))) % n;
    const want = Math.atan2(track.x[ahead] - car.pos.x, track.z[ahead] - car.pos.y);
    const error = Math.atan2(Math.sin(want - car.angle), Math.cos(want - car.angle));
    const turn = heading((ahead + 10) % n) - heading(at.index);
    const bend = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
    const target = bend > .5 ? 16 : bend > .25 ? 24 : 40;
    const { rpm, profile } = run.controls.powertrain.mount(car);
    const lever = !throttle.manual || shifted ? 0 : rpm > .9 * profile.redlineRpm ? 64 : rpm < .55 * profile.redlineRpm ? 128 : 0;
    shifted = lever !== 0;
    const input = buttons[lever | (car.speed < target ? 1 : car.speed > target + 3 ? 2 : 0) | (error > .03 ? 4 : error < -.03 ? 8 : 0)];
    inputs += input;
    circuitTick(route, run, timer, input);
  }
  if (!timer.done || timer.best === null) throw new Error(`Autopilot did not finish a valid race with ${carId}`);
  return { body: { track: 'interlagos', direction: 'down', carId, levels, throttle, inputs }, expected: { score: 0, timeMs: timer.best } };
}

const recordings = vehicles.map(drive);
writeFileSync('tools/drift/interlagos-recordings.json', JSON.stringify(recordings, null, 2) + '\n');
for (const { body, expected } of recordings) console.log(body.carId, body.inputs.length, expected);
