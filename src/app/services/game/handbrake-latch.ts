import { playerBrake } from '../../models/player-brake';
import type { Vehicle } from '../../models/vehicle';

/** Seconds the lever is held on a stopped car before it stays up by itself. */
const SET = 0.4;
/** Slower than this the car counts as stopped, m/s. */
const STOPPED = 0.3;

/** Holding the handbrake on a stopped car leaves it on after the key is let go. The next press lets the car go. */
export class HandbrakeLatch {
  private on = false;
  private held = 0;
  private freeing = false;
  private car?: object;

  reset(): void {
    this.on = this.freeing = false;
    this.held = 0;
  }

  /** @returns whether the handbrake is pulled. */
  step(dt: number, pressed: boolean, throttle: number, car: Pick<Vehicle, 'speed'>): boolean {
    if (this.car !== car) this.reset();
    this.car = car;
    if (!playerBrake.locks) return pressed;
    if (!pressed) {
      this.freeing = false;
      this.held = 0;
      return this.on;
    }
    if (this.on && this.held === 0) {
      this.on = false;
      this.freeing = true;
    }
    // On the throttle the driver is waiting to launch, so letting the key go must free the car.
    const parking = !this.freeing && !throttle && Math.abs(car.speed) < STOPPED;
    this.held = parking ? this.held + dt : 0;
    this.on ||= this.held >= SET;
    return true;
  }
}
