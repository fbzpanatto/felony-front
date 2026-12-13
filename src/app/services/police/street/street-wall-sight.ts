import { Vector2 } from 'three';
import type { Vehicle } from '../../../models/vehicle';
import type { CityService } from '../../city.service';
import { WALL_IMPACT_MIN } from '../../game/world-hit';
import { steeredHeading, type AimPoint } from '../../traffic/car-step-motion';

// Recheck the swept body before the next steering decision.
export const WALL_SCAN_PERIOD = 0.1;

const ENDS = [-1, 1] as const;

export class StreetWallSight {
  private readonly probe = new Vector2();
  private readonly normal = new Vector2();

  constructor(private readonly city: Pick<CityService, 'collideBuildings'>) {}

  clearPath(x: number, z: number, toX: number, toZ: number, radius: number, lots = false): boolean {
    const dx = toX - x, dz = toZ - z;
    const distance = Math.hypot(dx, dz);
    if (this.city.collideBuildings(this.probe.set(x + dx / 2, z + dz / 2), distance / 2 + radius, this.normal, lots) === null) return true;
    const steps = Math.ceil(distance / radius);
    for (let i = 1; i <= steps; i++) {
      if (this.city.collideBuildings(this.probe.set(x + dx * i / steps, z + dz * i / steps), radius, this.normal, lots)) return false;
    }
    return true;
  }

  speedLimit(car: Vehicle, aim: AimPoint, want: number, grip: number): number {
    if (want < 0 || car.onViaduct) return Infinity;
    const speed = Math.max(1, car.speed, Math.min(want, car.speed + car.spec.accel * (WALL_SCAN_PERIOD + Math.abs(car.speed) / car.spec.brake)));
    const brake = car.spec.brake * grip * 0.8;
    const reaction = speed * (WALL_SCAN_PERIOD + 1 / 30);
    const horizon = reaction + speed * speed / (2 * brake) + car.halfLen;
    const radius = car.spec.wid / 2;
    const reach = car.halfLen - radius;
    let x = car.pos.x, z = car.pos.y, angle = car.angle;
    const drift = Math.hypot(car.push.x, car.push.y);
    const searchRadius = car.halfLen + horizon * (1 + drift / speed) + radius;
    if (!this.city.collideBuildings(this.probe.set(x, z), searchRadius, this.normal)) return Infinity;
    const stride = Math.min(2 * radius, speed * 0.1);
    const dt = stride / speed;
    let push = 1;
    const decay = Math.exp(-car.spec.grip * grip * 0.55 * dt);
    for (let d = 0; d < horizon; d += stride) {
      const desired = Math.atan2(aim.x - x, aim.z - z);
      const previousAngle = angle;
      angle = steeredHeading(angle, desired, speed, car.spec.maxLateralG * grip, dt);
      const fx = Math.sin(angle), fz = Math.cos(angle);
      push *= decay;
      const vx = fx * speed + car.push.x * push, vz = fz * speed + car.push.y * push;
      x += vx * dt;
      z += vz * dt;
      const yaw = (angle - previousAngle) / dt;
      for (let k = 1; k >= -1; k--) {
        const forward = reach * k;
        if (this.dangerAt(x + fx * forward, z + fz * forward, radius, vx, vz)) {
          return Math.sqrt(2 * brake * Math.max(0, d - reaction));
        }
      }
      const corner = Math.min(0.1, radius);
      for (const end of ENDS) {
        for (const side of ENDS) {
          const dx = fx * end * (car.halfLen - corner) + fz * side * (radius - corner);
          const dz = fz * end * (car.halfLen - corner) - fx * side * (radius - corner);
          if (this.dangerAt(x + dx, z + dz, corner, vx + yaw * dz, vz - yaw * dx)) {
            return Math.sqrt(2 * brake * Math.max(0, d - reaction));
          }
        }
      }
    }
    return Infinity;
  }

  private dangerAt(x: number, z: number, radius: number, vx: number, vz: number): boolean {
    if (!this.city.collideBuildings(this.probe.set(x, z), radius, this.normal)) return false;
    return -(vx * this.normal.x + vz * this.normal.y) > WALL_IMPACT_MIN;
  }
}
