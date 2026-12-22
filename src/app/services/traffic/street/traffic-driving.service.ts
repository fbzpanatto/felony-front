import { Injectable } from '@angular/core';
import { CONFIG } from '../../../models/constants';
import { clamp } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import type { VehicleDriveAdapter } from '../../../models/vehicle-physics';
import type { StreetPath } from './lane-graph';
import { driveTo, routeProgress, steeringLook, swingAt } from './street-driver';

interface Navigation {
  readonly path: number;
  readonly seg: number;
  readonly s: number;
  readonly next: number;
  readonly passing: Vehicle | null;
  readonly detourGoal: number;
  readonly yieldGoal: number;
}

@Injectable({ providedIn: 'root' })
export class TrafficDrivingService {
  private readonly aim = { x: 0, z: 0 };
  private readonly controls = { throttle: 0, brake: 0, reverseThrottle: 0, steer: 0, handbrake: false };

  step(car: Vehicle, paths: readonly StreetPath[], state: Navigation, target: number,
    dt: number, terrain: VehicleDriveAdapter): number {
    const path = paths[state.path]!;
    this.aimAt(paths, path, state, steeringLook(car), car.spec.len > CONFIG.TRAFFIC_LONG_VEHICLE);
    driveTo(car, this.aim, target, dt, this.controls, terrain);
    return routeProgress(car, path, state.seg, state.s, dt);
  }

  private aimAt(paths: readonly StreetPath[], path: StreetPath, state: Navigation, look: number, long = false): void {
    let target = path, at = state.s + look, k = state.seg;
    if (at > path.length && state.next >= 0) {
      at -= path.length;
      target = paths[state.next]!;
      k = 0;
    }
    if (at > target.length && target.kind === 'connector' && target.succ.length === 1) {
      at -= target.length;
      target = paths[target.succ[0]!]!;
      k = 0;
    }
    at = Math.min(at, target.length);
    const last = target.xs.length - 2;
    while (k < last && target.cum[k + 1]! < at) k++;
    const span = target.cum[k + 1]! - target.cum[k]!;
    const u = span > 0 ? clamp((at - target.cum[k]!) / span, 0, 1) : 0;
    const lateral = (state.passing || state.detourGoal ? state.detourGoal : target === path ? state.yieldGoal : 0) + (long ? swingAt(target, at) : 0);
    this.aim.x = target.xs[k]! + (target.xs[k + 1]! - target.xs[k]!) * u - target.fz[k]! * lateral;
    this.aim.z = target.zs[k]! + (target.zs[k + 1]! - target.zs[k]!) * u + target.fx[k]! * lateral;
  }
}
