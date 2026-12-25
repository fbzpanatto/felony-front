import { writeFileSync } from 'node:fs';
import { CONFIG } from '../../src/app/models/constants';
import { factorySpec } from '../../src/app/services/api/vehicle-spec';
import { challengeVehicleSpec } from '../../src/app/services/challenges/challenge-vehicle';
import { circuitRoute } from '../../src/app/services/challenges/circuit/circuit-track';
import { circuitTick, gridStart, launch } from '../../src/app/services/challenges/circuit/lap-timer';
import { driftBuild } from '../../src/app/services/challenges/drift-build';
import { DriftRun, buttons } from '../../src/app/services/challenges/drift-run';
import { interlagos } from './circuit-fixture';

const levels = { maxSpeed: 10, accel: 30, brake: 0, control: 60, hp: 0, mass: 0 };

const LAPS = 3;
const vehicles = ['bavarian', 'interceptor-c5', 'superbike'] as const;

function drive(carId: typeof vehicles[number], grid?: { slot: number; total: number }) {
  const route = circuitRoute(interlagos), { track } = route, n = track.x.length;
  const spec = challengeVehicleSpec(factorySpec(carId, CONFIG.VEHICLES[carId]), driftBuild(carId, levels));
  // One recording shifts by hand, so the replay check covers the shifter bits.
  const throttle = { linearity: 0, saturation: 100, ...(carId === 'superbike' && { manual: true }) };
  const run = new DriftRun(route, carId, spec, throttle);
  const timer = grid ? gridStart(route, run, grid.slot, grid.total) : launch(route, run), laps = [''], clocks: number[] = [];
  const heading = (i: number) => Math.atan2(-track.nz[i], track.nx[i]);
  let shifted = false;
  while (timer.laps.length < LAPS && run.car.alive) {
    const { car } = run, at = track.locate(car.pos.x, car.pos.y)!;
    const ahead = (at.index + Math.max(4, Math.round(car.speed * .35))) % n;
    // One recording runs wide on its second lap, so the replay check covers the penalty.
    const wide = carId === 'interceptor-c5' && timer.laps.length === 1 && timer.station > 1000 && !timer.invalid;
    const [x, z] = track.point(ahead, wide ? track.left[ahead] + 1.7 : 0);
    const want = Math.atan2(x - car.pos.x, z - car.pos.y);
    const error = Math.atan2(Math.sin(want - car.angle), Math.cos(want - car.angle));
    const turn = heading((ahead + 10) % n) - heading(at.index);
    const bend = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
    const target = bend > .5 ? 16 : bend > .25 ? 24 : 40;
    const { rpm, profile } = run.controls.powertrain.mount(car);
    const lever = !throttle.manual || shifted ? 0 : rpm > .9 * profile.redlineRpm ? 64 : rpm < .55 * profile.redlineRpm ? 128 : 0;
    shifted = lever !== 0;
    const input = buttons[lever | (car.speed < target ? 1 : car.speed > target + 3 ? 2 : 0) | (error > .03 ? 4 : error < -.03 ? 8 : 0)];
    laps[laps.length - 1] += input;
    circuitTick(route, run, timer, input);
    if (timer.laps.length < laps.length) continue;
    laps.push('');
    clocks.push(Math.round(timer.elapsed));
  }
  if (timer.best === null) throw new Error(`Autopilot did not drive a valid lap with ${carId}`);
  return { body: { track: 'interlagos', direction: 'down', carId, levels, throttle }, laps: laps.slice(0, LAPS), grid,
    expected: timer.laps.map((lap, i) => ({ ...lap, clock: clocks[i] })) };
}

// The last one is a race from the back of the grid.
const recordings = [...vehicles.map(id => drive(id)), drive('bavarian', { slot: 7, total: LAPS })];
writeFileSync('tools/drift/interlagos-recordings.json', JSON.stringify(recordings, null, 2) + '\n');
for (const { body, laps, expected } of recordings) console.log(body.carId, laps.map(lap => lap.length), expected);
