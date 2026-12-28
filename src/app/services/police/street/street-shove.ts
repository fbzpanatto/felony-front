import { Vector2 } from 'three';
import { checkOBBCollision } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import type { CityService } from '../../city.service';
import { VERT_GATE } from '../../traffic/scan-passes';
import type { StreetWallSight } from './street-wall-sight';

export const SHOVE_SPEED = 2.4;
const NUDGE_S = 2.5;
const MAX_ROLLING_SPEED = 30 / 3.6;
const targets = new WeakMap<Vehicle, Vehicle>();

export function policeShove(cop: Vehicle, other: Vehicle, approach: number): boolean {
  return cop.role === 'police' && other.role === 'traffic' && cop.pursuing && cop.stun <= 0 &&
    approach <= SHOVE_SPEED + 0.3 && targets.get(cop) === other;
}

export class StreetShove {
  speed = 0;
  /** The car it is boxed in against and eases past, touching it if it must. */
  easing?: Vehicle;
  private easeT = 0;
  private readonly probe = new Vector2();
  private readonly normal = new Vector2();
  private elapsed = 0;
  private cooldown = 0;

  reset(car: Vehicle): void {
    targets.delete(car);
    this.elapsed = this.cooldown = 0;
    this.easing = undefined;
  }

  beginFrame(car: Vehicle, dt: number): void {
    if (!targets.delete(car)) this.elapsed = 0;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.easeT -= dt;
    if (this.easeT <= 0 || car.stun > 0 || !this.easing?.alive) this.easing = undefined;
    else targets.set(car, this.easing);
  }

  ease(other: Vehicle): void {
    this.easing = other;
    this.easeT = NUDGE_S;
  }

  tryPush(car: Vehicle, other: Vehicle, neighbors: readonly Vehicle[], walls: StreetWallSight,
    city: Pick<CityService, 'isOnRoad' | 'collideSignals'>, dt: number, desired = Infinity): boolean {
    if (this.cooldown > 0 || (car.type !== 'interceptor' && car.type !== 'swat') || car.stun > 0 || car.onViaduct ||
      car.speed < 0 || other.role !== 'traffic' || !other.alive || Math.abs(car.roadY - other.roadY) > VERT_GATE ||
      other.spec.cls !== 'car' || other.mass > car.mass || other.trailer || other.tractor || other.parked ||
      other.groundSpeed() > MAX_ROLLING_SPEED || Math.cos(other.angle - car.angle) < 0.94) return false;
    const fx = Math.sin(car.angle), fz = Math.cos(car.angle);
    const dx = other.pos.x - car.pos.x, dz = other.pos.y - car.pos.y;
    const along = other.vel.x * fx + other.vel.y * fz;
    if (dx * fx + dz * fz <= 0 || Math.abs(dx * fz - dz * fx) > 0.85 || along < -0.2 ||
        Math.abs(other.vel.x * fz - other.vel.y * fx) > 0.8 || car.speed - along > SHOVE_SPEED + 0.3 ||
        desired <= along + SHOVE_SPEED) return false;
    const radius = other.spec.wid / 2 + 0.2;
    const clear = 4 + Math.ceil(Math.max(0, along) * 0.8);
    for (let d = 0; d <= clear; d++) {
      const reach = other.halfLen - radius + d;
      const x = other.pos.x + fx * reach, z = other.pos.y + fz * reach;
      if (!city.isOnRoad(x, z, 0) || walls.blocked(car, x, z, radius, true) ||
        city.collideSignals(this.probe.set(x, z), radius, this.normal) !== null) return false;
    }
    this.probe.copy(other.pos).addScaledVector(this.normal.set(fx, fz), clear / 2);
    for (const v of neighbors) {
      if (v === car || v === other || !v.alive || Math.abs(v.roadY - other.roadY) > VERT_GATE) continue;
      if (targets.get(v) === other) return false;
      if (checkOBBCollision(this.probe, other.halfLen + clear / 2, radius, car.angle, v.pos, v.halfLen, v.spec.wid / 2, v.angle).collide) return false;
    }
    this.elapsed += dt;
    if (this.elapsed > 4) {
      this.cooldown = 2;
      return false;
    }
    this.speed = Math.max(0, along) + SHOVE_SPEED;
    targets.set(car, other);
    return true;
  }
}
