import type { Mesh } from 'three';
import type { Vehicle } from './vehicle';

/** Quickest swing of a loose wheel, rad/s, and the road speed that reaches it. */
const SWING = 15, SWING_SPEED = 6;
/** Well under 1, so the wheel overshoots and shivers before it settles. */
const DAMPING = 0.26;
/** Friction in the post: it holds a standing wheel, which the road no longer steers, 1/s. */
const STICTION = 9;
const LONGEST_STEP = 1 / 30;

interface Caster {
  readonly wheel: Mesh;
  /** No two casters are alike, so the pair never moves as one. */
  readonly pace: number;
  heading: number;
  turn: number;
  rolled: number;
}

export function looseRearWheels({ type }: Pick<Vehicle, 'type'>): boolean {
  return type === 'mach6';
}

/** Rear wheels that hang loose and follow the road like a shopping cart's. Only drawn: the physics never reads them. */
export class CasterWheels {
  private casters?: Caster[];
  private angle?: number;

  follow(car: Vehicle, radius: number, dt: number): void {
    this.casters ??= car.wheels.filter(wheel => !car.frontWheelPivots.some(pivot => pivot === wheel.parent))
      .map((wheel, i) => {
        wheel.rotation.order = 'YXZ';
        return { wheel, pace: 1 + 0.16 * i, heading: 0, turn: 0, rolled: 0 };
      });
    const swung = car.angle - (this.angle ?? car.angle);
    this.angle = car.angle;
    if (dt <= 0) return;
    const yaw = Math.atan2(Math.sin(swung), Math.cos(swung)) / dt, step = Math.min(dt, LONGEST_STEP);
    const sin = Math.sin(car.angle), cos = Math.cos(car.angle);
    const sideways = car.vel.x * cos - car.vel.y * sin, ahead = car.vel.x * sin + car.vel.y * cos;
    for (const caster of this.casters) {
      const { wheel } = caster;
      const across = sideways + yaw * wheel.position.z, along = ahead - yaw * wheel.position.x;
      const speed = Math.hypot(across, along), astray = Math.atan2(across, along) - caster.heading;
      const pull = Math.min(1, speed / SWING_SPEED), swing = SWING * caster.pace * pull;
      caster.turn += (swing * swing * Math.sin(astray) - (2 * DAMPING * swing + STICTION * (1 - pull)) * caster.turn) * step;
      caster.heading += caster.turn * step;
      caster.rolled += speed * Math.cos(astray) / radius * dt;
      wheel.rotation.set(caster.rolled, caster.heading, 0);
    }
  }
}
