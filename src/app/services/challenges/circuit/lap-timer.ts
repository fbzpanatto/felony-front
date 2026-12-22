import { CONFIG } from '../../../models/constants';
import type { DriftRun } from '../drift-run';
import type { CircuitRoute } from './circuit-track';

export const LAPS = 3;
// All four wheels off the asphalt: centre more than half a car width beyond the painted edge.
const TRACK_LIMIT = 1.2;
const SHORTCUT = 30;

export interface LapRecord { ms: number; valid: boolean }

/** Laps from a standing start at `start` metres; a lap ends each time the car crosses station 0 (the finish line). */
export class LapTimer {
  readonly laps: LapRecord[] = [];
  private position: number;
  private last: number;
  private lapStart = 0;
  private ms = 0;
  invalid = false;

  constructor(readonly length: number, start: number, readonly total = LAPS) {
    this.position = start;
    this.last = start;
  }

  get done(): boolean { return this.laps.length >= this.total; }
  get lap(): number { return Math.min(this.total, this.laps.length + 1); }
  get current(): number { return this.ms - this.lapStart; }
  get elapsed(): number { return this.ms; }
  get progress(): number { return Math.min(1, this.position / (this.length * this.total)); }
  get best(): number | null {
    const valid = this.laps.filter(lap => lap.valid).map(lap => lap.ms);
    return valid.length ? Math.min(...valid) : null;
  }

  /** `along` is the station of the nearest track point (null far off the circuit), `outside` its distance past the edge. */
  tick(ms: number, along: number | null, outside: number): void {
    if (this.done) return;
    this.ms += ms;
    if (outside > TRACK_LIMIT || along === null) this.invalid = true;
    if (along === null) return;
    let delta = along - this.last;
    if (delta > this.length / 2) delta -= this.length;
    if (delta < -this.length / 2) delta += this.length;
    this.last = along;
    if (Math.abs(delta) > SHORTCUT) this.invalid = true;
    this.position += delta;
    while (!this.done && this.position >= (this.laps.length + 1) * this.length) {
      this.laps.push({ ms: Math.round(this.ms - this.lapStart), valid: !this.invalid });
      this.lapStart = this.ms;
      this.invalid = false;
    }
  }
}

/** One fixed step of a race: the server replay runs this same step to validate the best lap. */
export function circuitTick(route: CircuitRoute, run: DriftRun, timer: LapTimer, input: string): void {
  run.tick(input);
  const at = route.track.locate(run.car.pos.x, run.car.pos.y);
  timer.tick(CONFIG.FIXED_DT * 1000, at ? (at.index + at.frac) * route.pack.track.step : null, at?.outside ?? Infinity);
}
