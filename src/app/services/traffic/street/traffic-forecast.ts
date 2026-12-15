import type { Vehicle } from '../../../models/vehicle';
import { STREET_STOP_MARGIN } from '../../city/street-signals';
import type { StreetPath } from './lane-graph';

export const FORECAST_STEP = 0.25;
export const FORECAST_HORIZON = 1.5;
const SAMPLES = FORECAST_HORIZON / FORECAST_STEP;

interface Route {
  readonly path: number;
  readonly next: number;
  readonly seg: number;
  readonly s: number;
  readonly red: boolean;
}

export class TrafficForecast {
  private readonly x = new Float64Array(SAMPLES + 1);
  private readonly z = new Float64Array(SAMPLES + 1);
  private expires = -Infinity;
  private path = -1;
  private next = -1;
  private red = false;

  invalidate(): void { this.expires = -Infinity; }

  update(car: Vehicle, route: Route, paths: readonly StreetPath[], time: number): void {
    if (time < this.expires && this.path === route.path && this.next === route.next && this.red === route.red) return;
    this.expires = time + 0.1;
    this.path = route.path;
    this.next = route.next;
    this.red = route.red;
    let path = paths[route.path]!, k = route.seg;
    const end = route.red ? Math.max(route.s, path.length - car.halfLen - STREET_STOP_MARGIN) : Infinity;
    const start = path.length;
    const next = paths[route.next];
    let originX = 0, originZ = 0, offset = 0;
    for (let i = 0; i <= SAMPLES; i++) {
      const distance = Math.min(end, route.s + i * FORECAST_STEP * car.speed);
      if (distance > start && next && !offset) {
        path = next;
        offset = start;
        k = 0;
      }
      const s = Math.min(path.length, distance - offset);
      while (k < path.fx.length - 1 && path.cum[k + 1]! < s) k++;
      const x = path.xs[k]! + path.fx[k]! * (s - path.cum[k]!);
      const z = path.zs[k]! + path.fz[k]! * (s - path.cum[k]!);
      if (!i) { originX = x; originZ = z; }
      this.x[i] = x - originX;
      this.z[i] = z - originZ;
    }
  }

  dx(seconds: number): number { return this.sample(this.x, seconds); }
  dz(seconds: number): number { return this.sample(this.z, seconds); }

  private sample(values: Float64Array, seconds: number): number {
    const at = Math.max(0, Math.min(SAMPLES, seconds / FORECAST_STEP));
    const i = Math.min(SAMPLES - 1, Math.floor(at));
    return values[i]! + (values[i + 1]! - values[i]!) * (at - i);
  }
}
