import { CONFIG } from './constants';
import { clamp } from './utils';

const swingShare = (speed: number): number => Math.min(1, speed / CONFIG.DRIFT_SWING_SPEED);

export class DriftDynamics {
  private swingTime = 0;
  private spinRate = 0;
  private edgeTime = 0;

  reset(): void {
    this.swingTime = this.spinRate = this.edgeTime = 0;
  }

  /** Share of the steering's turn left while the slide changes sides, since that turn grows as the car slows. */
  swing(speed: number): number {
    return this.swingTime > 0 ? swingShare(speed) : 1;
  }

  crossing(dt: number, side: number, steer: number, slip: number, speed = Infinity): boolean {
    if (side * steer < -0.25 && side * slip > CONFIG.DRIFT_EXIT_SLIP) {
      this.swingTime = CONFIG.DRIFT_SWING_TIME / swingShare(speed);
    } else {
      this.swingTime = Math.max(0, this.swingTime - dt);
    }
    return this.swingTime > 0;
  }

  losesGrip(slip: number, limit: number, previous: number, dt: number): boolean {
    const opening = (Math.abs(slip) - Math.abs(previous)) / dt;
    const margin = clamp(opening * CONFIG.DRIFT_SPIN_LOOKAHEAD, 0, CONFIG.DRIFT_SPIN_MARGIN);
    if (Math.abs(slip) >= limit + CONFIG.DRIFT_SPIN_HARD) return true;
    this.edgeTime = Math.abs(slip) >= limit - margin ? this.edgeTime + dt : Math.max(0, this.edgeTime - 2 * dt);
    return this.edgeTime >= CONFIG.DRIFT_EDGE_GRACE;
  }

  beginSpin(rate: number): void {
    this.swingTime = this.edgeTime = 0;
    this.spinRate = rate;
  }

  spinYaw(dt: number, remaining: number, yaw: number, grip: number): number {
    const recovery = 1 - remaining / CONFIG.DRIFT_SPIN_TIME;
    const blend = recovery * recovery * (3 - 2 * recovery);
    const result = this.spinRate + (yaw - this.spinRate) * blend;
    this.spinRate *= Math.exp(-grip * dt);
    return result;
  }
}
