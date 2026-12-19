import { writeFileSync } from 'node:fs';
import '../../src/app/services/challenges/mountain/campos-fixture';
import { camposRoute } from '../../src/app/services/challenges/mountain/campos-route';
import { RANK_LIMIT_MS } from '../../src/app/services/challenges/course';
import { DriftRun, buttons } from '../../src/app/services/challenges/drift-run';
import { driftBuild } from '../../src/app/services/challenges/drift-build';
import { challengeVehicleSpec } from '../../src/app/services/challenges/challenge-vehicle';
import { factorySpec } from '../../src/app/services/api/vehicle-spec';
import { CONFIG } from '../../src/app/models/constants';
import type { Point } from '../../src/app/services/challenges/course';

const levels = { maxSpeed: 10, accel: 30, brake: 0, control: 60, hp: 0, mass: 0 };
const throttle = { linearity: 0, saturation: 100 };
const cruise = 60;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function drive(direction: 'up' | 'down', carId: 'bavarian' | 'interceptor-c5') {
  const spec = challengeVehicleSpec(factorySpec(carId, CONFIG.VEHICLES[carId]), driftBuild(carId, levels));
  const route = camposRoute(direction);
  const run = new DriftRun(route, carId, spec, throttle);
  const points: Point[] = [route.course.start, ...route.course.gates];
  const gap = (i: number) => Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
  const heading = (i: number) => Math.atan2(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
  let index = 0, inputs = '';
  while (!run.attempt.result && run.timeMs < RANK_LIMIT_MS) {
    const car = run.car, x = car.pos.x, z = car.pos.y;
    const away = (i: number) => Math.hypot(points[i][0] - x, points[i][1] - z);
    while (index < points.length - 2 && away(index + 1) < away(index)) index++;
    let aim = index;
    for (let d = 0; aim < points.length - 1 && d < 6 + car.speed / 2; aim++) d += gap(aim);
    const error = wrap(Math.atan2(points[aim][0] - x, points[aim][1] - z) - car.angle);
    let turn = 0;
    for (let k = index, d = 0; k < points.length - 2 && d < 25 + car.speed * 2; k++) {
      d += gap(k);
      turn = Math.max(turn, Math.abs(wrap(heading(k + 1) - heading(index))));
    }
    const target = Math.max(9, cruise * (1 - turn / 1.6));
    const mask = (car.speed < target ? 1 : car.speed > target + 2 ? 2 : 0) | (Math.abs(error) > 0.03 ? error > 0 ? 4 : 8 : 0);
    inputs += buttons[mask];
    run.tick(buttons[mask]);
  }
  if (run.attempt.result?.reason !== '') throw new Error(`Autopilot did not finish ${direction} with ${carId}`);
  return { body: { track: 'sp123', direction, carId, levels, throttle, inputs }, expected: { score: run.attempt.points, timeMs: run.timeMs } };
}

const recordings = (['bavarian', 'interceptor-c5'] as const).flatMap(car => (['down', 'up'] as const).map(dir => drive(dir, car)));
writeFileSync('tools/drift/sp123-recordings.json', JSON.stringify(recordings, null, 2) + '\n');
for (const { body, expected } of recordings) console.log(body.carId, body.direction, expected);
