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

const CENTERED = [Math.PI / 3, 2 * Math.PI / 3, Math.PI] as const;
const OFFSET = [Math.PI * 80 / 180, Math.PI * 135 / 180, Math.PI] as const;
const MANEUVER_SPEED = 3.5;

export class ThreePointTurn {
  private leg = 0;
  private elapsed = 0;
  speed = 0;
  steer = 0;

  private ends: readonly number[] = CENTERED;

  start(offset: boolean): void {
    this.ends = offset ? OFFSET : CENTERED;
    this.leg = -1;
    this.elapsed = 0;
  }

  cancel(): void { this.leg = 0; }
  get active(): boolean { return this.leg !== 0; }
  get reversing(): boolean { return this.leg === 2; }

  update(car: Vehicle, side: number, remaining: number, dt: number): boolean {
    this.elapsed += dt;
    if (this.elapsed > 9) return false;
    const v = Math.abs(car.speed);
    if (this.leg === -1) {
      this.speed = this.steer = 0;
      if (v >= 0.4) return true;
      this.leg = 1;
    }
    const distance = (remaining - Math.PI + this.ends[this.leg - 1]!) * car.wheelbase / Math.tan(car.spec.steerMax);
    const brake = 0.85 * (this.reversing ? car.spec.accel : car.spec.brake);
    const stop = this.leg < 3 && distance <= 0.08 + v * dt + v * v / (2 * brake);
    if (stop && v < 0.4) this.leg++;
    this.steer = this.reversing ? -side : side;
    const ready = car.steer * this.steer > car.spec.steerMax * 0.9;
    this.speed = stop || !ready ? 0 : this.reversing ? -2.8 : MANEUVER_SPEED;
    return true;
  }
}

export interface TurnOrigin {
  pos: Vector2;
  angle: number;
  speed: number;
  delay: number;
}

export class StreetTurnaround {
  context?: PoliceContext;
  private readonly pose = new Vector2();
  private readonly probe = new Vector2();
  private readonly normal = new Vector2();
  private readonly projected = new Vector2();

  constructor(private readonly city: Pick<CityService, 'collideBuildings' | 'collideSignals'>) {}

  clear(car: Vehicle, neighbors: readonly Vehicle[], side: number, sweep: number, origin?: TurnOrigin): boolean {
    const { spec } = car;
    const { angle, pos, speed } = origin ?? car;
    const fx = Math.sin(angle), fz = Math.cos(angle);
    const brakeDistance = speed > TURNAROUND_STEER_SPEED
      ? (speed ** 2 - TURNAROUND_SPEED ** 2) / (2 * spec.brake * 0.8) : 0;
    const brakeTime = brakeDistance / Math.max(1, (speed + TURNAROUND_SPEED) / 2);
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
      if (!this.poseClear(car, neighbors, yaw, time + (origin?.delay ?? 0))) return false;
    }
    return true;
  }

  threePointClear(car: Vehicle, neighbors: readonly Vehicle[], side: number, phase: 'center' | 'offset' | 'forward' | 'reverse',
    origin?: TurnOrigin): boolean {
    const { spec } = car;
    const { angle, speed, pos } = origin ?? car;
    const radius = car.wheelbase / Math.tan(spec.steerMax);
    const planning = phase === 'center' || phase === 'offset';
    const run = planning ? speed * speed / (1.6 * spec.brake) : 0;
    const steps = Math.ceil(run / STEP_M);
    this.pose.copy(pos);
    for (let i = 1; i <= steps; i++) {
      this.pose.x += Math.sin(angle) * run / steps;
      this.pose.y += Math.cos(angle) * run / steps;
      if (!this.poseClear(car, neighbors, angle, (origin?.delay ?? 0) + i * run / steps / Math.max(1, speed / 2))) return false;
    }
    const ends = phase === 'offset' ? OFFSET : CENTERED;
    let start = 0;
    for (let leg = 0; leg < (planning ? 3 : 1); leg++) {
      const end = planning ? ends[leg]! : 0.85 / radius;
      const count = Math.ceil((end - start) * radius / STEP_M);
      const arc = side * (end - start) / count;
      const back = planning ? leg === 1 : phase === 'reverse';
      const r = (back ? -side : side) * radius;
      for (let i = 0; i < count; i++) {
        const yaw = angle + side * start + i * arc;
        this.pose.x += r * (Math.cos(yaw) - Math.cos(yaw + arc));
        this.pose.y += r * (Math.sin(yaw + arc) - Math.sin(yaw));
        const time = (start + (i + 1) * Math.abs(arc)) * radius / MANEUVER_SPEED;
        if (!this.poseClear(car, neighbors, yaw + arc, time + (origin?.delay ?? 0))) return false;
      }
      start = end;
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
