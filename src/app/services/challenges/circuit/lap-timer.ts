import { CONFIG } from '../../../models/constants';
import type { DriftRun } from '../drift-run';
import type { CircuitRoute } from './circuit-track';

/** Exit of Junção, at the speed a flying lap carries there. */
const LAUNCH = { station: 3322, speed: 25 };
/** Leaving the track holds the car at the Formula 1 pit lane speed (m/s) until it has been back for this long. */
const PENALTY = { ms: 5000, speed: 80 / 3.6, brake: 14 };
const SHORTCUT = 30;
/** Race start on the grid painted by `raceAsphalt`: metres between boxes, side of the half width, nose behind the box line. */
const GRID = { spacing: 8, side: .47, nose: .3 };

export interface LapRecord { ms: number; valid: boolean }

/** Laps from `start` metres; a lap ends each time the car crosses station 0 (the finish line).
 *  Without a `total`, a negative start is the approach to it. A race counts from its first tick. */
export class LapTimer {
  readonly laps: LapRecord[] = [];
  private position: number;
  private last: number;
  private lapStart = 0;
  private ms = 0;
  invalid = false;
  /** Milliseconds left at the penalty speed. */
  penalty = 0;
  approach: boolean;

  constructor(readonly length: number, start: number, readonly total = Infinity) {
    this.position = start;
    this.last = (start + length) % length;
    this.approach = start < 0 && total === Infinity;
  }

  get done(): boolean { return this.laps.length >= this.total; }
  get lap(): number { return Math.min(this.total, this.laps.length + 1); }
  get current(): number { return this.approach ? 0 : this.ms - this.lapStart; }
  get elapsed(): number { return this.ms; }
  /** Metres from the finish line of the first lap: what race positions compare. */
  get distance(): number { return this.position; }
  /** Metres into the current lap; negative on the approach. */
  get station(): number { return this.position - this.laps.length * this.length; }
  get best(): number | null {
    const valid = this.laps.filter(lap => lap.valid).map(lap => lap.ms);
    return valid.length ? Math.min(...valid) : null;
  }

  /** `along` is the station of the nearest track point (null far off the circuit), `off` when no wheel is on the track. */
  tick(ms: number, along: number | null, off: boolean): void {
    if (this.done) return;
    this.ms += ms;
    this.penalty = off ? PENALTY.ms : Math.max(0, this.penalty - ms);
    if (off) this.invalid = true;
    if (along === null) return;
    let delta = along - this.last;
    if (delta > this.length / 2) delta -= this.length;
    if (delta < -this.length / 2) delta += this.length;
    this.last = along;
    const cut = Math.abs(delta) > SHORTCUT;
    if (cut) this.invalid = true;
    this.position += delta;
    if (this.approach) {
      if (this.position < 0) {
        this.invalid = false;
        return;
      }
      this.approach = false;
      this.lapStart = this.ms;
    }
    while (!this.done && this.position >= (this.laps.length + 1) * this.length) {
      this.laps.push({ ms: Math.round(this.ms - this.lapStart), valid: !this.invalid });
      this.lapStart = this.ms;
      // A cut across the line shortens the lap it opens too.
      this.invalid = cut;
    }
  }
}

/** Puts a new run on the approach to a flying lap. The server checks the laps from this same state. */
export function launch({ track, pack, support }: CircuitRoute, { car }: DriftRun): LapTimer {
  const { length, step } = pack.track, i = Math.round(LAUNCH.station / step);
  car.pos.set(...track.point(i));
  car.angle = Math.atan2(-track.nz[i], track.nx[i]);
  car.speed = LAUNCH.speed;
  car.vel.set(Math.sin(car.angle) * car.speed, Math.cos(car.angle) * car.speed);
  support(car);
  return new LapTimer(length, i * step - length);
}

/** Where the car of a grid slot (0 is pole) stands for the start. */
export function gridBox({ track, pack }: CircuitRoute, slot: number, halfLen: number) {
  const { start, step } = pack.track, n = track.x.length, box = slot + 1;
  const station = start - box * GRID.spacing - GRID.nose - halfLen;
  const at = station / step + n, i = Math.floor(at) % n, j = track.next(i), frac = at % 1;
  const left = track.left[i], half = (left + track.right[i]) / 2;
  const side = left - half + (box % 2 ? 1 : -1) * GRID.side * half;
  const [x0, z0] = track.point(i, side), [x1, z1] = track.point(j, side);
  return { x: x0 + frac * (x1 - x0), z: z0 + frac * (z1 - z0), angle: Math.atan2(-track.nz[i], track.nx[i]), station };
}

/** Puts a new run on its grid slot, stopped, for a race of `total` laps. The server checks the laps from this same state. */
export function gridStart(route: CircuitRoute, { car }: DriftRun, slot: number, total: number): LapTimer {
  const { x, z, angle, station } = gridBox(route, slot, car.halfLen);
  car.pos.set(x, z);
  car.angle = angle;
  route.support(car);
  return new LapTimer(route.pack.track.length, station, total);
}

/** Formula 1 rule: the car is off only when no wheel touches the asphalt, white line included. */
function offTrack({ track }: CircuitRoute, { car, contact }: DriftRun): boolean {
  const sin = Math.sin(car.angle), cos = Math.cos(car.angle);
  return !!contact?.wheels.every(({ x, z, patch }) => {
    const at = track.locate(car.pos.x + cos * x + sin * z, car.pos.y - sin * x + cos * z);
    return !at || at.outside > patch;
  });
}

/** Slows the car from its speed `before` this step. Below the limit no engine can pull past it. */
function holdBack({ car }: DriftRun, before: number): void {
  const speed = Math.abs(car.speed);
  const limit = Math.max(PENALTY.speed, before - PENALTY.brake * CONFIG.FIXED_DT);
  if (speed <= limit) return;
  const keep = limit / speed;
  car.vel.multiplyScalar(keep);
  car.speed *= keep;
  car.lateral *= keep;
}

/** One fixed step on the circuit: the server runs this same step to check each lap. */
export function circuitTick(route: CircuitRoute, run: DriftRun, timer: LapTimer, input: string): void {
  const before = Math.abs(run.car.speed);
  run.tick(input);
  if (timer.penalty > 0) holdBack(run, before);
  const at = route.track.locate(run.car.pos.x, run.car.pos.y);
  timer.tick(CONFIG.FIXED_DT * 1000, at ? (at.index + at.frac) * route.pack.track.step : null, offTrack(route, run));
}
