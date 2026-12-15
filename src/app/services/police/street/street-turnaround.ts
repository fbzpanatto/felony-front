import type { PoliceContext } from '../model';
import { Vector2 } from 'three';
import { CONFIG } from '../../../models/constants';
import { checkOBBCollision } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import type { CityService } from '../../city.service';
import { placeBarrier } from '../../game/place-support';
import { streetDeckContains, streetOverpassBlocks } from '../../game/street-overpass-support';
import { VERT_GATE } from '../../traffic/scan-passes';

export const TURNAROUND_SPEED = 6;
export const TURNAROUND_STEER_SPEED = TURNAROUND_SPEED + 1;
export const TURNAROUND_SCAN_M = 38;

const STEP_M = 0.65;
const CLEARANCE_M = 0.35;

export class StreetTurnaround {
  context?: PoliceContext;
  private readonly pose = new Vector2();
  private readonly probe = new Vector2();
  private readonly normal = new Vector2();
  private readonly projected = new Vector2();

  constructor(private readonly city: Pick<CityService, 'collideBuildings' | 'collideSignals'>) {}

  clear(car: Vehicle, neighbors: readonly Vehicle[], side: number, sweep: number): boolean {
    const { angle, pos, spec } = car;
    const fx = Math.sin(angle), fz = Math.cos(angle);
    const brakeDistance = car.speed > TURNAROUND_STEER_SPEED
      ? (car.speed ** 2 - TURNAROUND_SPEED ** 2) / (2 * spec.brake * 0.8) : 0;
    const brakeTime = brakeDistance / Math.max(1, (car.speed + TURNAROUND_SPEED) / 2);
    const fade = 1 - CONFIG.STEER_SPEED_FADE * (TURNAROUND_SPEED / spec.maxSpeed) ** CONFIG.STEER_SPEED_CURVE;
    const radius = Math.max(car.wheelbase / Math.tan(spec.steerMax * fade), TURNAROUND_SPEED ** 2 / (9.81 * spec.maxLateralG));
    const arcDistance = sweep * radius;
    const steps = Math.ceil((brakeDistance + arcDistance) / STEP_M);
    for (let i = 1; i <= steps; i++) {
      const distance = (brakeDistance + arcDistance) * i / steps;
      const straight = Math.min(brakeDistance, distance), arc = distance - straight;
      const yaw = angle + side * arc / radius;
      this.pose.set(pos.x + fx * straight + side * radius * (fz - Math.cos(yaw)),
        pos.y + fz * straight + side * radius * (Math.sin(yaw) - fx));
      const time = brakeTime * (straight / (brakeDistance || 1)) + arc / TURNAROUND_SPEED;
      if (!this.poseClear(car, neighbors, yaw, time)) return false;
    }
    return true;
  }

  private poseClear(car: Vehicle, neighbors: readonly Vehicle[], yaw: number, time: number): boolean {
    const width = car.spec.wid / 2;
    const radius = width + CLEARANCE_M;
    const reach = Math.max(0, car.halfLen - width);
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (let i = -1; i <= 1; i++) {
      const x = this.pose.x + fx * reach * i, z = this.pose.y + fz * reach * i;
      if (car.onViaduct) {
        if (!streetDeckContains(x, z, radius)) return false;
      } else if (car.onPlaceRoad) {
        if (placeBarrier(this.probe.set(x, z), radius, this.normal)) return false;
      } else if (streetOverpassBlocks(x, z, radius) ||
        this.city.collideBuildings(this.probe.set(x, z), radius, this.normal) !== null ||
        this.city.collideSignals(this.probe.set(x, z), radius, this.normal) !== null) return false;
    }
    for (const other of neighbors) {
      if (other === car || !other.alive || Math.abs(car.roadY - other.roadY) > VERT_GATE) continue;
      const ctx = this.context;
      const route = other.role === 'traffic' && ctx?.traffic?.forecast?.(other, ctx.time);
      if (route) this.projected.set(other.pos.x + route.dx(time), other.pos.y + route.dz(time));
      else this.projected.copy(other.pos).addScaledVector(other.vel, Math.min(time, 1.4));
      const separation = car.halfLen + other.halfLen + 2;
      if (this.pose.distanceToSquared(this.projected) > separation * separation) continue;
      if (checkOBBCollision(this.pose, car.halfLen + CLEARANCE_M, radius, yaw,
        this.projected, other.halfLen, other.spec.wid / 2, other.angle).collide) return false;
    }
    return true;
  }
}
