import type { VehicleControls } from '../../models/vehicle-physics';

const GRAVITY = 9.81;
const LIFT = .002;
const COAST: VehicleControls = { throttle: 0, brake: 0, reverseThrottle: 0, steer: 0, handbrake: false };

interface Body {
  roadY: number;
  roadGrade: number;
  readonly speed: number;
}

/** Vertical state on top of the kinematic road support: the car leaves a crest when the road falls away faster than gravity. */
export class JumpFlight {
  airborne = false;
  /** Downward speed at the last touchdown, m/s; zero on other ticks. */
  landing = 0;
  private y = NaN;
  private vy = 0;

  controls(input: VehicleControls): VehicleControls {
    return this.airborne ? COAST : input;
  }

  grade(car: Body): number {
    return this.airborne ? 0 : car.roadGrade;
  }

  /** Call after the road support has written the ground height under the axles. */
  settle(car: Body, dt: number): void {
    const ground = car.roadY;
    this.landing = 0;
    if (Number.isNaN(this.y)) {
      this.y = ground;
      this.vy = NaN;
      return;
    }
    const y = this.y + this.vy * dt - GRAVITY * dt * dt / 2;
    if (!Number.isNaN(this.vy) && y > ground + LIFT) {
      this.airborne = true;
      this.y = y;
      this.vy -= GRAVITY * dt;
      car.roadY = y;
      car.roadGrade = Math.max(-.6, Math.min(.6, this.vy / Math.max(5, Math.abs(car.speed))));
      return;
    }
    if (this.airborne) this.landing = -this.vy;
    this.airborne = false;
    const limit = .5 * Math.abs(car.speed);
    this.vy = Math.max(-limit, Math.min(limit, (ground - this.y) / dt));
    this.y = ground;
  }
}
