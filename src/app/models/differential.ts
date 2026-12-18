import type { AdvancedField, CarSetup } from './car-setup';

const SPIN = 0.5;
const POWER_SLIP = 0.35;
const FWD_UNDERSTEER = 0.5;
const SCRUB = 0.3;
const CARRY = 0.5;

export function differentialLock(setup: CarSetup, unlocked: Record<AdvancedField, boolean>): number | undefined {
  const value = unlocked.diffLock ? setup.advanced?.diffLock ?? 50 : 50;
  return value === 50 ? undefined : (value - 50) / 50;
}

export function differentialSpin(lock: number, lateralLoad: number, driveShare: number): number {
  return 1 + SPIN * lock * driveShare * (0.5 + 0.5 * lateralLoad);
}

// Exponent of the throttle-held drift: locked keeps both wheels spinning at part throttle.
export function differentialCarry(lock: number, driveShare: number): number {
  return 2 * (1 + CARRY * lock * driveShare);
}

export function differentialPowerSlip(lock: number): number {
  return 1 + POWER_SLIP * lock;
}

export function differentialFwdUndersteer(lock: number): number {
  return 1 - FWD_UNDERSTEER * lock;
}

// Open never turns tighter than the steering geometry; only locking scrubs the inside wheel.
export function differentialTurn(lock: number, steer: number, wheelbase: number, width: number, throttle: number): number {
  const split = Math.abs(Math.tan(steer)) * width * 0.85 / wheelbase;
  return 1 - SCRUB * Math.max(0, lock) * split * (0.4 + 0.6 * throttle);
}
