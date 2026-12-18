import { Vector2 } from 'three';
import { CONFIG } from '../../models/constants';
import { DRIVE_SIDE } from '../../models/road-profile';
import { clamp } from '../../models/utils';
import type { Vehicle } from '../../models/vehicle';
import { placeBarrier } from '../game/place-support';
import type { StreetPath } from './street/lane-graph';
import type { StreetTrafficContext, StreetTrafficDeps } from './street/street-traffic';

export const YIELD_SIDE = -DRIVE_SIDE;
const MARGIN = 0.4;
const STEP = 0.25;
const SCAN_SECONDS = 0.12;
const RANGE = 45;
// Keep the yielding car inside the passing pilot's 1.5 m leader window, allowing steering overshoot.
const MAX_SHIFT = Math.min(CONFIG.TRAFFIC_YIELD_SHIFT, 1.25);

type YieldContext = Pick<StreetTrafficContext, 'time' | 'heat' | 'forEachVehicleInto'>;
type Road = StreetTrafficDeps['city'];

interface YieldState {
  s: number;
  seg: number;
  yieldGoal: number;
  curbTarget: number;
  nextCurbScan: number;
  passing: Vehicle | null;
  detourGoal: number;
  recovery: { readonly active: boolean };
  claimed: number;
  held: number;
  red: boolean;
}

export class PoliceYield {
  private readonly neighbors: Vehicle[] = [];
  private readonly probe = new Vector2();
  private readonly normal = new Vector2();

  step(t: Vehicle, state: YieldState, path: StreetPath, ctx: YieldContext,
    city: Road, dt: number): number {
    if (ctx.heat < 1 && !state.yieldGoal) {
      t.sirenLatched = false;
      state.curbTarget = state.nextCurbScan = 0;
      return Infinity;
    }
    const remaining = path.length - state.s;
    const rate = 1.85 - 0.5 * t.temper;
    const returnTime = (remaining - t.halfLen - 4) / Math.max(2, t.speed) - 0.8;
    const free = path.kind === 'lane' && !path.ring && !path.level && !t.onViaduct && !t.trailer &&
      !t.receivingShove && !state.recovery.active && !state.passing && !state.detourGoal &&
      !state.red && state.claimed < 0 && state.held < 0 && state.s > t.halfLen && returnTime > 0;
    if (!free) {
      t.sirenLatched = false;
      state.curbTarget = state.nextCurbScan = 0;
    } else if (ctx.time >= state.nextCurbScan) {
      state.nextCurbScan = ctx.time + SCAN_SECONDS;
      const room = this.available(t, state, path, ctx);
      state.curbTarget = this.clearance(t, state, path, city, Math.min(room, rate * returnTime));
    }

    state.yieldGoal += clamp(state.curbTarget - state.yieldGoal, -rate * dt, rate * dt);
    if (!t.sirenLatched || t.sirenIgnore || !state.curbTarget) return Infinity;
    return Math.max(CONFIG.TRAFFIC_YIELD_KEEP, t.cruise * 0.7);
  }

  private available(t: Vehicle, state: YieldState, path: StreetPath, ctx: YieldContext): number {
    this.neighbors.length = 0;
    ctx.forEachVehicleInto(t.pos.x, t.pos.y, this.neighbors, RANGE);
    const fx = path.fx[state.seg]!, fz = path.fz[state.seg]!;
    const offset = YIELD_SIDE * ((t.pos.y - path.zs[state.seg]!) * fx - (t.pos.x - path.xs[state.seg]!) * fz);
    let siren = false, occupied = false;
    let room = path.laneSlot && path.laneSlot.fromLeft < path.laneSlot.count - 1 ? 0.5 : MAX_SHIFT;
    for (const other of this.neighbors) {
      if (other === t || Math.abs(other.roadY - t.roadY) > 2.5) continue;
      const dx = other.pos.x - t.pos.x, dz = other.pos.y - t.pos.y;
      const along = dx * fx + dz * fz, side = YIELD_SIDE * (dz * fx - dx * fz);
      const speed = other.vel.x * fx + other.vel.y * fz;
      if (!siren && ctx.heat >= 1 && Math.abs(side) < 7 && dx * dx + dz * dz <= RANGE * RANGE &&
          other.role === 'police' && other.alive && other.pursuing && !other.isBlock && !other.parked) {
        const heading = Math.sin(other.angle) * fx + Math.cos(other.angle) * fz;
        const behind = heading > 0.75 && along <= 0 && (speed > 3 || speed >= 0 && along > -18);
        const oncoming = heading < -0.75 && along > 0 && along < 26 && speed < -3;
        siren = behind || oncoming;
      }

      const span = t.halfLen + other.halfLen + 1;
      const ahead = along + 0.6 * (speed - t.vel.x * fx - t.vel.y * fz);
      if (Math.min(along, ahead) > span || Math.max(along, ahead) < -span) continue;
      const width = (t.spec.wid + other.spec.wid) / 2 + MARGIN;
      const drift = 0.6 * YIELD_SIDE * (other.vel.y * fx - other.vel.x * fz);
      if (side > t.spec.wid / 2) room = Math.min(room, offset + side + Math.min(0, drift) - width);
      else if (side + Math.max(0, drift) > -width - state.yieldGoal) occupied = true;
    }
    if (siren && !t.sirenLatched) t.sirenIgnore = Math.random() < t.temper * 0.15;
    t.sirenLatched = siren;
    if (siren && !t.sirenIgnore) return room;
    return occupied ? Math.min(room, state.yieldGoal) : 0;
  }

  private clearance(t: Vehicle, state: YieldState, path: StreetPath, city: Road, room: number): number {
    if (!city.isOnRoad || room < STEP) return 0;
    const radius = t.spec.wid / 2 + MARGIN;
    const end = Math.min(path.length, state.s + t.halfLen + Math.max(3, t.speed * 0.8));
    let k = state.seg;
    while (k > 0 && path.cum[k]! > state.s - t.halfLen) k--;
    for (let s = state.s - t.halfLen; s < end + 2; s += 2) {
      const at = Math.min(s, end);
      while (k < path.fx.length - 1 && path.cum[k + 1]! < at) k++;
      const fx = path.fx[k]!, fz = path.fz[k]!;
      const x = path.xs[k]! + fx * (at - path.cum[k]!);
      const z = path.zs[k]! + fz * (at - path.cum[k]!);
      while (room >= STEP) {
        const offset = YIELD_SIDE * room;
        const edge = YIELD_SIDE * (room + radius);
        this.probe.set(x - fz * offset, z + fx * offset);
        if (city.isOnRoad(x - fz * edge, z + fx * edge)) {
          const blocked = t.onPlaceRoad ? placeBarrier(this.probe, radius, this.normal)
            : city.collideBuildings(this.probe, radius, this.normal, true) !== null;
          if (!blocked) break;
        }
        room -= STEP;
      }
      if (room < STEP) return 0;
    }
    return room;
  }
}
