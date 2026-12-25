import { DRIVE_SIDE } from '../../../models/road-profile';
import type { Vehicle } from '../../../models/vehicle';
import { VERT_GATE } from '../../traffic/scan-passes';
import type { StreetPath } from '../../traffic/street/lane-graph';
import { FORECAST_HORIZON, FORECAST_STEP, type TrafficForecast } from '../../traffic/street/traffic-forecast';
import type { PoliceContext } from '../model';
import { sameRoad } from './lane-ahead';
import type { StreetCop } from './street-cop';
import type { StreetPoliceDeps } from './street-police-deps';
import type { StreetWallSight } from './street-wall-sight';

const CHECK_INTERVAL = 0.1;
const SIDES = [DRIVE_SIDE, -DRIVE_SIDE] as const;
export const SCAN_MAX = 80;
export const GAP_BRAKE_SHARE = 0.6;
export const OVERTAKE_RATE = 4;

export class SoloPass {
  private readonly nearby: Vehicle[] = [];
  private readonly forecasts: (TrafficForecast | undefined)[] = [];
  private lane?: StreetPath;
  private leader?: Vehicle;
  private checkAt = 0;
  private offset = 0;
  speed = Infinity;

  reset(): void {
    this.leader = undefined;
    this.lane = undefined;
    this.nearby.length = this.forecasts.length = 0;
    this.checkAt = this.offset = 0;
    this.speed = Infinity;
  }

  plan(sc: StreetCop, lane: StreetPath, neighbors: readonly Vehicle[], ctx: PoliceContext,
    walls: StreetWallSight, city: Pick<StreetPoliceDeps['city'], 'isOnRoad'>): number {
    const c = sc.car;
    if (!sameRoad(this.lane, lane) || ctx.time < this.checkAt - CHECK_INTERVAL || (!sc.passing && this.offset)) this.reset();
    if (lane.ring || sc.grip < 0.95 || c.speed < 6 || c.stun > 0 || !ctx.traffic?.forecast ||
        sc.turnSide || sc.threePoint.active || Math.abs(sc.bend) > 0.025) {
      this.reset();
      return 0;
    }
    if (ctx.time < this.checkAt && (!this.leader || this.leader.alive && neighbors.includes(this.leader))) return this.offset;
    this.lane = lane;
    this.checkAt = ctx.time + CHECK_INTERVAL;
    const previous = this.leader;
    this.leader = undefined;
    const held = this.offset;
    this.offset = 0;
    this.speed = Infinity;
    if (!previous && (sc.passing || sc.offset)) return 0;

    const horizon = Math.min(SCAN_MAX, lane.length - sc.s);
    const reach = Math.min(horizon, c.speed * 2.4 + c.spec.len);
    const fx = lane.fx[sc.seg]!, fz = lane.fz[sc.seg]!;
    const start = (c.pos.y - lane.zs[sc.seg]!) * fx - (c.pos.x - lane.xs[sc.seg]!) * fz;
    if (Math.abs(start) > 4 || Math.cos(c.angle - lane.angle[sc.seg]!) < 0.9) return 0;
    let lead: Vehicle | undefined, distance = reach, lateral = 0;
    this.nearby.length = 0;
    for (const v of neighbors) {
      if (v === c || !v.alive) continue;
      const ahead = (v.pos.x - c.pos.x) * fx + (v.pos.y - c.pos.y) * fz;
      if (ahead < -v.halfLen - c.halfLen - 1 || ahead > horizon) continue;
      let k = sc.seg;
      while (k + 1 < lane.fx.length && lane.cum[k + 1]! < sc.s + horizon &&
          (v.pos.x - lane.xs[k + 1]!) * lane.fx[k]! + (v.pos.y - lane.zs[k + 1]!) * lane.fz[k]! > 0) k++;
      const x = v.pos.x - lane.xs[k]!, z = v.pos.y - lane.zs[k]!;
      const side = z * lane.fx[k]! - x * lane.fz[k]!;
      const along = x * lane.fx[k]! + z * lane.fz[k]!;
      const d = lane.cum[k]! - sc.s + along;
      const u = Math.min(1, Math.max(0, along / (lane.cum[k + 1]! - lane.cum[k]!)));
      // A downhill car can be several metres below us on the same road.
      const height = lane.ys[k]! + u * (lane.ys[k + 1]! - lane.ys[k]!);
      if (Math.abs(v.roadY - height) > VERT_GATE) continue;
      this.nearby.push(v);
      if (v.role !== 'traffic' || v.speed < 1 || previous && v !== previous) continue;
      if (Math.abs(side) > 1.5 || d >= distance || Math.cos(v.angle - lane.angle[k]!) < 0.94 ||
          (!previous && (d < c.spec.len + 3 || c.speed - v.speed < 4))) continue;
      lead = v;
      distance = d;
      lateral = side;
    }
    if (!lead) return 0;
    for (let i = 0; i < this.nearby.length; i++) {
      const v = this.nearby[i]!;
      const route = v.role === 'traffic' ? ctx.traffic.forecast(v, ctx.time) : undefined;
      if (v === lead && !route) return 0;
      this.forecasts[i] = route;
    }

    const room = (c.spec.wid + lead.spec.wid) / 2 + 0.7;
    const bodies = c.halfLen + lead.halfLen + 0.7;
    const accel = c.spec.maxLateralG * sc.grip * 9.81 * 0.8;
    for (const side of SIDES) {
      const offset = previous ? held : lateral + side * room;
      if (offset * sc.offset < 0 || Math.abs(offset) > 4.5) continue;
      const shift = Math.abs(offset - start);
      const seconds = Math.max(shift / OVERTAKE_RATE, 2 * Math.sqrt(shift / accel));
      if (!previous && distance - bodies < (c.speed - lead.speed) * (seconds + 0.25)) continue;
      const limit = shift > 0.5 ? lead.speed + Math.max(0, distance - bodies) / seconds : Infinity;
      const speed = Math.min(sc.desire, limit, Math.max(c.speed, lead.speed + 5));
      if (speed <= lead.speed + 2) continue;
      const closing = Math.max(0, c.speed - speed);
      if (closing > seconds * c.spec.brake * sc.grip * GAP_BRAKE_SHARE) continue;
      const entry = Math.max(c.spec.len, speed * seconds);
      const clear = speed * Math.max(0, distance + bodies) / (speed - lead.speed);
      const exit = clear + speed * Math.max(Math.abs(offset) / OVERTAKE_RATE, 2 * Math.sqrt(Math.abs(offset) / accel));
      if (exit + c.halfLen > horizon) continue;
      if (this.clear(sc, lane, start, offset, entry, clear, exit, speed, walls, city)) {
        this.leader = lead;
        this.speed = limit;
        this.offset = offset;
        return offset;
      }
      if (previous) break;
    }
    return 0;
  }

  private clear(sc: StreetCop, lane: StreetPath, start: number, offset: number, entry: number,
    clear: number, exit: number, speed: number,
    walls: StreetWallSight, city: Pick<StreetPoliceDeps['city'], 'isOnRoad'>): boolean {
    const c = sc.car, radius = c.spec.wid / 2 + 0.25;
    const steps = Math.ceil(exit / radius);
    let k = sc.seg;
    for (let i = 1; i <= steps; i++) {
      const d = exit * i / steps, at = sc.s + d, time = d / speed;
      while (k + 1 < lane.fx.length && lane.cum[k + 1]! < at) k++;
      const fx = lane.fx[k]!, fz = lane.fz[k]!;
      const curve = Math.abs(lane.angle[k + 1]! - lane.angle[k]!) / (lane.cum[k + 1]! - lane.cum[k]!);
      if (speed * speed * curve > c.spec.maxLateralG * 9.81 * sc.grip * 0.65) return false;
      const shift = d > clear ? offset * (exit - d) / (exit - clear) : start + (offset - start) * Math.min(1, d / entry);
      const x = lane.xs[k]! + fx * (at - lane.cum[k]!) - fz * shift;
      const z = lane.zs[k]! + fz * (at - lane.cum[k]!) + fx * shift;
      if (!city.isOnRoad(x, z, 0) || walls.blocked(c, x, z, radius, true)) return false;
      const t = Math.min(time, FORECAST_HORIZON);
      const extra = time - t;
      for (let n = 0; n < this.nearby.length; n++) {
        const v = this.nearby[n]!;
        const along = (v.pos.x - x) * fx + (v.pos.y - z) * fz;
        const lateral = (v.pos.y - z) * fx - (v.pos.x - x) * fz;
        if (Math.abs(along) < c.halfLen + v.halfLen && Math.abs(lateral + shift - offset) < c.spec.wid + v.spec.wid &&
            v.vel.x * fx + v.vel.y * fz < -1) return false;
        const route = this.forecasts[n];
        const rx = route ? route.dx(t) : v.vel.x * t;
        const rz = route ? route.dz(t) : v.vel.y * t;
        const vx = route ? (rx - route.dx(t - FORECAST_STEP)) / Math.min(t, FORECAST_STEP) : v.vel.x;
        const vz = route ? (rz - route.dz(t - FORECAST_STEP)) / Math.min(t, FORECAST_STEP) : v.vel.y;
        const dx = v.pos.x - x + rx + extra * vx;
        const dz = v.pos.y - z + rz + extra * vz;
        if (Math.abs(dx * fx + dz * fz) > c.halfLen + v.halfLen + 0.7) continue;
        const motion = Math.hypot(vx, vz);
        const across = motion > 0.1 ? Math.abs(vx * fz - vz * fx) / motion : Math.abs(Math.sin(v.angle - lane.angle[k]!));
        if (Math.abs(dz * fx - dx * fz) < radius + v.spec.wid / 2 + v.halfLen * across) return false;
      }
    }
    return true;
  }
}
