import type { VehicleControls } from '../../models/vehicle-physics';

const GRAVITY = 9.81;
const LIFT = .002;
const COAST: VehicleControls = { throttle: 0, brake: 0, reverseThrottle: 0, steer: 0, handbrake: false };

export interface FlightBody {
  roadY: number;
  roadGrade: number;
  readonly speed: number;
  readonly pos?: { x: number; y: number };
}

/** Vertical state on top of the kinematic road support: the car leaves a crest when the road falls away faster than gravity. */
export class JumpFlight {
  airborne = false;
  /** Downward speed at the last touchdown, m/s; zero on other ticks. */
  landing = 0;
  private y = NaN;
  private vy = 0;
  private x = NaN;
  private z = NaN;
  private surface = NaN;

  controls(input: VehicleControls): VehicleControls {
    return this.airborne ? COAST : input;
  }

  /** Call after the road support has written the ground height under the axles. */
  settle(car: FlightBody, dt: number, droop = .1): void {
    if (!(dt > 0)) return;
    const ground = car.roadY;
    const speed = Math.abs(car.speed);
    const limit = .5 * speed;
    const moved = car.pos ? Math.hypot(car.pos.x - this.x, car.pos.y - this.z) : 0;
    const delta = ground - this.surface;
    this.surface = ground;
    this.x = car.pos?.x ?? 0;
    this.z = car.pos?.y ?? 0;
    this.landing = 0;
    // A respawn or a deck switch is not a launch ramp.
    if (!Number.isFinite(this.y) || moved > 2 + speed * dt * 2 || Math.abs(delta) > 1 + moved) {
      this.y = ground;
      this.vy = NaN;
      this.airborne = false;
      return;
    }
    const y = this.y + this.vy * dt - GRAVITY * dt * dt / 2;
    if ((this.airborne || speed > 1) && y > ground + LIFT) {
      this.y = y;
      this.vy -= GRAVITY * dt;
      // A short dip first uses suspension travel. Accumulate separation across fixed steps.
      if (!this.airborne) {
        const travel = .35 * droop;
        if (y - ground <= travel) return;
        this.y -= travel;
        this.airborne = true;
      }
      car.roadY = this.y;
      car.roadGrade = Math.max(-.6, Math.min(.6, this.vy / Math.max(5, Math.abs(car.speed))));
      return;
    }
    const vertical = Math.max(-limit, Math.min(limit, delta / dt));
    if (this.airborne) this.landing = Math.max(0, vertical - this.vy + GRAVITY * dt);
    this.airborne = false;
    this.vy = vertical;
    this.y = ground;
  }
}
