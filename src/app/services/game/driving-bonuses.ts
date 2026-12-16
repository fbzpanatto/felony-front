import { CONFIG } from '../../models/constants';
import type { Vehicle } from '../../models/vehicle';

export class DrivingBonuses {
  driftDuration = 0;
  driftCashGained = 0;
  highSpeedDuration = 0;

  drift(dt: number, slip: number, speed: number, prime: number, wave: number): void {
    this.driftDuration += dt;
    const amount = slip * this.driftDuration * (speed / 15) * dt * (prime * 0.0005) * wave;
    if (amount > 0) this.driftCashGained += amount;
  }

  finishDrift(car: Vehicle): number {
    const payout = this.driftCashGained > 0.01 ? this.driftCashGained : 0;
    this.driftDuration = this.driftCashGained = 0;
    return car.traumaTimer > 0 || car.driftSpinT > 0 ? -payout : payout;
  }

  highSpeed(dt: number, speed: number, prime: number, wave: number): number {
    this.highSpeedDuration += dt;
    if (this.highSpeedDuration < 1) return 0;
    this.highSpeedDuration -= 1;
    return speed / CONFIG.HIGH_SPEED_THRESHOLD * (prime * 0.004) * wave;
  }
}

export function driftSlip(car: Vehicle): number {
  return car.drifting ? Math.max(0, Math.abs(car.lateral) - 1.5) : 0;
}

export function atHighSpeed(car: Vehicle): boolean {
  return car.traumaTimer <= 0 && car.groundSpeed() >= CONFIG.HIGH_SPEED_THRESHOLD;
}
