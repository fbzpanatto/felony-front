import { clamp } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import type { StreetPath } from '../../traffic/street/lane-graph';
import { VERT_GATE } from '../../traffic/scan-passes';
import { FORECAST_HORIZON, FORECAST_STEP } from '../../traffic/street/traffic-forecast';
import type { PoliceContext } from '../model';
import type { StreetCop } from './street-cop';
import type { StreetPoliceDeps } from './street-police-deps';
import type { StreetWallSight } from './street-wall-sight';

export type Track = Pick<StreetPath, 'xs' | 'zs' | 'ys' | 'cum' | 'fx' | 'fz' | 'angle' | 'length'>;

export class CorridorPoint {
  x = 0;
  z = 0;
  y = 0;
  fx = 0;
  fz = 0;
  angle = 0;
  seg = 0;

  sample(lane: Track, at: number, offset: number): void {
    let k = this.seg;
    while (k < lane.fx.length - 1 && lane.cum[k + 1]! < at) k++;
    this.seg = k;
    const d = at - lane.cum[k]!;
    const u = clamp(d / (lane.cum[k + 1]! - lane.cum[k]!), 0, 1);
    this.angle = lane.angle[k]! + u * (lane.angle[k + 1]! - lane.angle[k]!);
    this.fx = Math.sin(this.angle);
    this.fz = Math.cos(this.angle);
    this.x = lane.xs[k]! + d * lane.fx[k]! - this.fz * offset;
    this.z = lane.zs[k]! + d * lane.fz[k]! + this.fx * offset;
    this.y = lane.ys[k]! + u * (lane.ys[k + 1]! - lane.ys[k]!);
  }
}

export class PursuitCorridor {
  private readonly point = new CorridorPoint();
  speed = Infinity;
  ignore?: Vehicle;
  /** Side room kept from other cars. */
  margin = 0.15;
  /** Extra room kept from walls, growing from none at the car so that one already beside a rail can still leave it. */
  wallRoom = 0;
  /** How far the last sweep got, and how fast the vehicle that ended it moves along the line. */
  reached = 0;
  pace = NaN;

  clear(sc: Pick<StreetCop, 'car' | 's' | 'seg' | 'grip'>, lane: Track, start: number, offset: number, entry: number, reach: number,
        neighbors: readonly Vehicle[], ctx: PoliceContext, walls: StreetWallSight | undefined,
        city: Pick<StreetPoliceDeps['city'], 'isOnRoad'>): boolean {
    const c = sc.car;
    this.reached = 0;
    this.pace = NaN;
    if (sc.s + reach + c.halfLen > lane.length) return false;
    const p = this.point;
    p.seg = sc.seg;
    const slope = Math.sin(lane.angle[sc.seg]! - c.angle);
    const maxCurvature = Math.tan(c.spec.steerMax) / c.wheelbase;
    const steps = Math.ceil(reach / (c.spec.wid / 2));
    let x = c.pos.x, z = c.pos.y, angle = c.angle, length = 0;
    this.speed = Infinity;
    for (let i = 1; i <= steps; i++) {
      const d = i * reach / steps;
      const u = Math.min(1, d / entry);
      // Preserve the current heading when checking a lane change already in progress.
      const shift = start + (offset - start) * u * u * (3 - 2 * u) + slope * entry * u * (1 - u) ** 2;
      p.sample(lane, sc.s + d, shift);
      const span = Math.hypot(p.x - x, p.z - z);
      if (span < 0.05) return false;
      const fx = (p.x - x) / span, fz = (p.z - z) / span;
      const yaw = Math.atan2(fx, fz);
      const curvature = 2 * Math.abs(Math.sin((yaw - angle) / 2)) / span;
      if (i > 1 && curvature > maxCurvature) return false;
      if (i > 1 && curvature > 0.01) {
        const limit = c.spec.maxLateralG * sc.grip * 9.81 * 0.8 / curvature;
        this.speed = Math.min(this.speed, Math.sqrt(limit + 1.5 * c.spec.brake * length));
      }
      length += span;
      if (!this.free(c, fx, fz, length / Math.max(5, c.speed), neighbors, ctx) ||
          walls && (!city.isOnRoad(p.x, p.z, 0) || !this.fits(c, fx, fz, walls, 0.15 + this.wallRoom * Math.min(1, length / 15)))) return false;
      this.reached = length;
      x = p.x;
      z = p.z;
      angle = yaw;
    }
    return true;
  }

  private fits(c: Vehicle, fx: number, fz: number, walls: StreetWallSight, room: number): boolean {
    const p = this.point, width = c.spec.wid / 2;
    const span = c.halfLen - width;
    for (let i = -1; i <= 1; i++) {
      if (walls.blocked(c, p.x + fx * span * i, p.z + fz * span * i, width + room, true)) return false;
    }
    for (let end = -1; end <= 1; end += 2) {
      for (let side = -1; side <= 1; side += 2) {
        if (walls.blocked(c, p.x + fx * c.halfLen * end + fz * width * side,
          p.z + fz * c.halfLen * end - fx * width * side, 0.1, true)) return false;
      }
    }
    return true;
  }

  private free(c: Vehicle, fx: number, fz: number, time: number, neighbors: readonly Vehicle[], ctx: PoliceContext): boolean {
    const p = this.point, { margin } = this;
    for (const v of neighbors) {
      if (v === c || v === this.ignore || !v.alive || Math.abs(v.roadY - p.y) > VERT_GATE) continue;
      if (v.role === 'police' && Math.cos(c.angle - v.angle) > 0.75 &&
          (v.pos.x - c.pos.x) * Math.sin(c.angle) + (v.pos.y - c.pos.y) * Math.cos(c.angle) <
          -c.halfLen - v.halfLen - 1 && v.speed <= c.speed + 2) continue;
      const route = v.role === 'traffic' ? ctx.traffic?.forecast?.(v, ctx.time) : undefined;
      const t = Math.min(time, FORECAST_HORIZON);
      const dx = v.pos.x - p.x + (route ? route.dx(t) : v.vel.x * t);
      const dz = v.pos.y - p.z + (route ? route.dz(t) : v.vel.y * t);
      if (dx * dx + dz * dz > (c.halfLen + v.halfLen + 2) ** 2) continue;
      const prev = Math.max(0, t - FORECAST_STEP);
      const tx = route ? route.dx(t) - route.dx(prev) : 0;
      const tz = route ? route.dz(t) - route.dz(prev) : 0;
      const travel = Math.hypot(tx, tz);
      const vx = travel > 0.05 ? tx / travel : Math.sin(v.angle);
      const vz = travel > 0.05 ? tz / travel : Math.cos(v.angle);
      const dot = Math.abs(fx * vx + fz * vz), across = Math.abs(fx * vz - fz * vx);
      if (Math.abs(dx * fx + dz * fz) > c.halfLen + dot * v.halfLen + across * v.spec.wid / 2 + margin ||
          Math.abs(dx * fz - dz * fx) > c.spec.wid / 2 + dot * v.spec.wid / 2 + across * v.halfLen + margin ||
          Math.abs(dx * vx + dz * vz) > v.halfLen + dot * c.halfLen + across * c.spec.wid / 2 + margin ||
          Math.abs(dx * vz - dz * vx) > v.spec.wid / 2 + dot * c.spec.wid / 2 + across * c.halfLen + margin) continue;
      this.pace = v.vel.x * fx + v.vel.y * fz;
      return false;
    }
    return true;
  }
}
