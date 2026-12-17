import { Vector2 } from 'three';
import { checkOBBCollision } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import type { CityService } from '../../city.service';
import { VERT_GATE } from '../../traffic/scan-passes';
import type { StreetWallSight } from './street-wall-sight';

export const SHOVE_SPEED = 2.4;
const targets = new WeakMap<Vehicle, Vehicle>();

export function policeShove(cop: Vehicle, other: Vehicle, approach: number): boolean {
  return cop.role === 'police' && other.role === 'traffic' && cop.pursuing && cop.stun <= 0 &&
    approach <= SHOVE_SPEED + 0.3 && targets.get(cop) === other;
}

export class StreetShove {
  private readonly probe = new Vector2();
  private readonly normal = new Vector2();
  private elapsed = 0;
  private cooldown = 0;

  reset(car: Vehicle): void {
    targets.delete(car);
    this.elapsed = this.cooldown = 0;
  }

  beginFrame(car: Vehicle, dt: number): void {
    if (!targets.delete(car)) this.elapsed = 0;
    this.cooldown = Math.max(0, this.cooldown - dt);
  }

  tryPush(car: Vehicle, other: Vehicle, neighbors: readonly Vehicle[], walls: StreetWallSight,
    city: Pick<CityService, 'isOnRoad' | 'collideSignals'>, dt: number): boolean {
    if (this.cooldown > 0 || (car.type !== 'interceptor' && car.type !== 'swat') || car.stun > 0 || car.onViaduct ||
      car.speed < 0 || car.speed > SHOVE_SPEED + 0.4 || other.role !== 'traffic' || !other.alive ||
      other.spec.cls !== 'car' || other.mass > car.mass || other.trailer || other.tractor || other.parked ||
      other.groundSpeed() > SHOVE_SPEED + 0.3 || Math.cos(other.angle - car.angle) < 0.94) return false;
    const fx = Math.sin(car.angle), fz = Math.cos(car.angle);
    const dx = other.pos.x - car.pos.x, dz = other.pos.y - car.pos.y;
    if (dx * fx + dz * fz <= 0 || Math.abs(dx * fz - dz * fx) > 0.85 || other.vel.x * fx + other.vel.y * fz < -0.2) return false;
    const radius = other.spec.wid / 2 + 0.2;
    for (let d = 0; d <= 4; d++) {
      const reach = other.halfLen - radius + d;
      const x = other.pos.x + fx * reach, z = other.pos.y + fz * reach;
      if (!city.isOnRoad(x, z, 0) || walls.blocked(car, x, z, radius, true) ||
        city.collideSignals(this.probe.set(x, z), radius, this.normal) !== null) return false;
    }
    this.probe.copy(other.pos).addScaledVector(this.normal.set(fx, fz), 2);
    for (const v of neighbors) {
      if (v === car || v === other || !v.alive || Math.abs(v.roadY - other.roadY) > VERT_GATE) continue;
      if (targets.get(v) === other) return false;
      if (checkOBBCollision(this.probe, other.halfLen + 2, radius, car.angle, v.pos, v.halfLen, v.spec.wid / 2, v.angle).collide) return false;
    }
    this.elapsed += dt;
    if (this.elapsed > 4) {
      this.cooldown = 2;
      return false;
    }
    targets.set(car, other);
    return true;
  }
}
