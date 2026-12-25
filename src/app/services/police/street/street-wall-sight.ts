import { Vector2 } from 'three';
import type { Vehicle } from '../../../models/vehicle';
import type { CityService } from '../../city.service';
import { placeBarrier } from '../../game/place-support';
import { WALL_IMPACT_MIN } from '../../game/world-hit';
import { steeredHeading, type AimPoint } from '../../traffic/car-step-motion';

// Recheck the swept body before the next steering decision.
export const WALL_SCAN_PERIOD = 0.1;

const ENDS = [-1, 1] as const;

export class StreetWallSight {
  steering = 0;
  private readonly probe = new Vector2();
  private readonly normal = new Vector2();

  constructor(private readonly city: Pick<CityService, 'collideBuildings'>) {}

  blocked(car: Vehicle, x: number, z: number, radius: number, lots = false): boolean {
    this.probe.set(x, z);
    return car.onPlaceRoad ? placeBarrier(this.probe, radius, this.normal)
      : this.city.collideBuildings(this.probe, radius, this.normal, lots) !== null;
  }

  roadClear(car: Vehicle, x: number, z: number, city: Pick<CityService, 'isOnRoad'>, steps: number): boolean {
    const dx = (x - car.pos.x) / steps, dz = (z - car.pos.y) / steps;
    const radius = car.spec.wid / 2;
    for (let i = 1; i <= steps; i++) {
      const px = car.pos.x + dx * i, pz = car.pos.y + dz * i;
      if (!city.isOnRoad(px, pz, 0) || this.blocked(car, px, pz, radius, true)) return false;
    }
    return true;
  }

  clearPath(car: Vehicle, toX: number, toZ: number, radius: number, lots = false, railSteps = 1): boolean {
    const x = car.pos.x, z = car.pos.y;
    const dx = toX - x, dz = toZ - z;
    if (car.onPlaceRoad) {
      for (let i = 0; i < railSteps; i++) {
        const t = (i + 0.5) / railSteps;
        if (this.blocked(car, x + dx * t, z + dz * t, radius)) return false;
      }
      return true;
    }
    const distance = Math.hypot(dx, dz);
    if (this.city.collideBuildings(this.probe.set(x + dx / 2, z + dz / 2), distance / 2 + radius, this.normal, lots) === null) return true;
    const steps = Math.ceil(distance / radius);
    for (let i = 1; i <= steps; i++) {
      if (this.city.collideBuildings(this.probe.set(x + dx * i / steps, z + dz * i / steps), radius, this.normal, lots)) return false;
    }
    return true;
  }

  speedLimit(car: Vehicle, aim: AimPoint, want: number, grip: number, followLane = false): number {
    this.steering = 0;
    if (want < 0 || car.onViaduct) return Infinity;
    if (grip < .01) return 0;
    const speed = Math.max(1, car.speed, Math.min(want, car.speed + car.spec.accel * (WALL_SCAN_PERIOD + Math.abs(car.speed) / car.spec.brake)));
    const brake = car.spec.brake * grip * 0.8;
    const reaction = speed * (WALL_SCAN_PERIOD + 1 / 30);
    const horizon = reaction + speed * speed / (2 * brake) + car.halfLen;
    const radius = car.spec.wid / 2;
    const reach = car.halfLen - radius;
    const clearance = radius + Math.min(0.35, speed * 0.02);
    let x = car.pos.x, z = car.pos.y, angle = car.angle;
    if (car.onPlaceRoad) {
      const fx = Math.sin(angle), fz = Math.cos(angle);
      const extra = Math.max(0, speed - 20);
      const ahead = reach + Math.min(14, speed * (0.3 + Math.min(0.05, extra * 0.005)));
      if (this.blocked(car, x + fx * ahead, z + fz * ahead, clearance)) {
        const closing = -(fx * this.normal.x + fz * this.normal.y);
        if (closing > 0) this.steering = fz * this.normal.x - fx * this.normal.y;
        if (closing * speed > WALL_IMPACT_MIN || closing > 0.6) {
          return Math.sqrt(2 * brake * Math.max(0, ahead - reach - reaction - radius));
        }
      }
    } else {
      const drift = Math.hypot(car.push.x, car.push.y);
      const searchRadius = car.halfLen + horizon * (1 + drift / speed) + radius;
      if (!this.city.collideBuildings(this.probe.set(x, z), searchRadius, this.normal)) return Infinity;
    }
    const stride = car.onPlaceRoad ? radius : Math.min(2 * radius, speed * 0.1);
    const dt = stride / speed;
    const lateralG = car.onPlaceRoad
      ? Math.min(car.spec.maxLateralG * grip, speed * speed * Math.tan(car.spec.steerMax) / (9.81 * car.wheelbase))
      : car.spec.maxLateralG * grip;
    let push = 1;
    const decay = Math.exp(-car.spec.grip * grip * 0.55 * dt);
    for (let d = 0; d < horizon; d += stride) {
      const dx = aim.x - x, dz = aim.z - z;
      const passed = dx * Math.sin(angle) + dz * Math.cos(angle) <= 0;
      // Past the aim there is nothing left to steer for: a wall met there is off the route. A missed aim still counts.
      if (passed && car.onPlaceRoad && !followLane && dx * dx + dz * dz < car.halfLen ** 2) break;
      const desired = passed && followLane ? angle : Math.atan2(dx, dz);
      const previousAngle = angle;
      angle = steeredHeading(angle, desired, speed, lateralG, dt);
      const fx = Math.sin(angle), fz = Math.cos(angle);
      push *= decay;
      const vx = fx * speed + car.push.x * push, vz = fz * speed + car.push.y * push;
      x += vx * dt;
      z += vz * dt;
      if (car.onPlaceRoad) {
        if (!this.blocked(car, x + fx * reach, z + fz * reach, clearance)) continue;
        const closing = -(vx * this.normal.x + vz * this.normal.y);
        if (closing <= 0) continue;
        if (d < speed * 0.35) this.steering = fz * this.normal.x - fx * this.normal.y;
        if (closing <= WALL_IMPACT_MIN) continue;
        return Math.sqrt(2 * brake * Math.max(0, d - reaction));
      }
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
    if (-(vx * this.normal.x + vz * this.normal.y) <= WALL_IMPACT_MIN) return false;
    this.steering = (vz * this.normal.x - vx * this.normal.y) / Math.max(1, Math.hypot(vx, vz));
    return true;
  }
}
