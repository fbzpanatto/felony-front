import './mountain-fixtures';
import { writeFileSync } from 'node:fs';
import '../../src/app/services/challenges/mountain/campos-fixture';
import { mountainRoute } from '../../src/app/services/challenges/mountain/campos-route';
import { rallyTracks, runSurface, tracks, type DriftTrack } from '../../src/app/services/challenges/mountain/mountain-tracks';
import { RANK_LIMIT_MS } from '../../src/app/services/challenges/course';
import { lineUp } from '../../src/app/services/challenges/mountain/start-line';
import { DriftRun, buttons } from '../../src/app/services/challenges/drift-run';
import { driftBuild } from '../../src/app/services/challenges/drift-build';
import { challengeVehicleSpec } from '../../src/app/services/challenges/challenge-vehicle';
import { factorySpec } from '../../src/app/services/api/vehicle-spec';
import { CONFIG } from '../../src/app/models/constants';
import type { Point } from '../../src/app/services/challenges/course';

const track = (Object.keys(tracks) as DriftTrack[]).find(t => t === process.env['DRIFT_TRACK']) ?? 'sp123';
const levels = { maxSpeed: 10, accel: 30, brake: 0, control: 60, hp: 0, mass: 0 };
const throttle = { linearity: 0, saturation: 100 };
const rally = rallyTracks.has(track);
const tight = track !== 'sp123';
/** Cruising speed, and the slide angle past which the handbrake is let go: this simple driver only finishes each mountain with its own pair. */
const [cruise, widest] = track === 'haruna' ? [24, .22] : track === 'rastro' ? [24, .18] : [60, 0];
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function drive(direction: 'up' | 'down', carId: 'bavarian' | 'interceptor-c5' | 'delta' | 'escort', grid?: { slot: number; cars: number }) {
  const spec = challengeVehicleSpec(factorySpec(carId, CONFIG.VEHICLES[carId]), driftBuild(carId, levels));
  const route = mountainRoute(track, direction);
  const run = new DriftRun(route, carId, spec, throttle, undefined, runSurface(track));
  if (grid) lineUp(route, run, grid.slot, grid.cars);
  const points: Point[] = [route.course.start, ...route.course.gates];
  const gap = (i: number) => Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
  const heading = (i: number) => Math.atan2(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
  const limits = rally ? points.slice(0, -2).map((_, i) => {
    const curvature = Math.abs(wrap(heading(i + 1) - heading(i))) / gap(i);
    return Math.max(6, Math.sqrt(7.5 / Math.max(curvature, .0001)));
  }) : [];
  function rallySpeed(index: number): number {
    let speed = 38;
    for (let k = index, d = 0; k < limits.length && d < 150; k++) {
      speed = Math.min(speed, Math.sqrt(limits[k] ** 2 + 12 * Math.max(0, d - 7)));
      d += gap(k);
    }
    return speed;
  }
  let index = 0, inputs = '';
  while (!run.attempt.result && run.timeMs < RANK_LIMIT_MS) {
    const car = run.car, x = car.pos.x, z = car.pos.y;
    const away = (i: number) => Math.hypot(points[i][0] - x, points[i][1] - z);
    while (index < points.length - 2 && away(index + 1) < away(index)) index++;
    let aim = index;
    const lookahead = rally ? 3 + car.speed * .45 : tight ? 2 + car.speed / 3 : 6 + car.speed / 2;
    for (let d = 0; aim < points.length - 1 && d < lookahead; aim++) d += gap(aim);
    const error = wrap(Math.atan2(points[aim][0] - x, points[aim][1] - z) - car.angle);
    let turn = 0;
    for (let k = index, d = 0; !rally && k < points.length - 2 && d < 25 + car.speed * 2; k++) {
      d += gap(k);
      turn = Math.max(turn, Math.abs(wrap(heading(k + 1) - heading(index))));
    }
    const target = rally ? rallySpeed(index) : Math.max(9, cruise * (1 - turn / 1.6));
    const brake = tight && turn > .27 && Math.abs(error) > .07 && car.speed > 13 && Math.abs(car.slipAngle) < widest;
    const mask = (brake ? 16 : 0) | (car.speed < target ? 1 : car.speed > target + 2 ? 2 : 0) | (Math.abs(error) > 0.03 ? error > 0 ? 4 : 8 : 0);
    inputs += buttons[mask];
    run.tick(buttons[mask]);
    if (rally && run.impact) throw new Error(`Rally contact at gate ${index} with ${carId}`);
  }
  if (run.attempt.result?.reason !== '') throw new Error(`Autopilot did not finish ${direction} with ${carId}`);
  return { body: { track, direction, carId, levels, throttle, inputs }, expected: { score: rallyTracks.has(track) ? 0 : run.attempt.points, timeMs: run.timeMs } };
}

const cars = rally ? ['delta', 'escort'] as const : ['bavarian', 'interceptor-c5'] as const;
const recordings = cars.flatMap(car => (rally ? ['down'] as const : ['down', 'up'] as const).map(dir => drive(dir, car)));
writeFileSync(`tools/drift/${track}-recordings.json`, JSON.stringify(recordings, null, 2) + '\n');
for (const { body, expected } of recordings) console.log(body.carId, body.direction, expected);
// One run from the outer place of a full start line stands for the online races of every stage.
if (track === 'haruna') {
  const grid = { slot: 0, cars: 8 };
  writeFileSync('tools/drift/race-recording.json', JSON.stringify({ grid, ...drive('down', 'bavarian', grid) }, null, 2) + '\n');
}
