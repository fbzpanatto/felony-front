import { CONFIG } from './constants';
import { clamp } from './utils';

export function driftExitWeight(slip: number, gripRecovery: number): number {
  const slide = clamp(Math.abs(slip) / CONFIG.DRIFT_EXIT_SLIP, 0, 1);
  return (1 - gripRecovery) * slide * slide * (3 - 2 * slide);
}

export function driftLateralSpeed(
  forward: number, lateral: number, steer: number, axleSpeed: number,
  frontGrip: number, rearGrip: number, lateralLimit: number, dt: number, frontShift = 0,
): number {
  const cos = Math.cos(steer);
  const frontSlip = (lateral + axleSpeed) * cos - forward * Math.sin(steer);
  const rearSlip = lateral - axleSpeed;
  const slipSquared = frontSlip * frontSlip;
  const sinSquared = slipSquared / (Math.max(1, forward * forward) + slipSquared);
  const frontRetention = Math.max(CONFIG.DRIFT_FRONT_GRIP_FLOOR, 1 / (1 + 3 * sinSquared));
  const front = clamp(frontSlip * frontGrip, -lateralLimit, lateralLimit) * cos * frontRetention;
  const rear = clamp(rearSlip * rearGrip, -lateralLimit, lateralLimit);
  const blend = clamp((Math.abs(forward) - CONFIG.DRIFT_SUSTAIN_SPEED) / (CONFIG.DRIFT_FULL_SPEED - CONFIG.DRIFT_SUSTAIN_SPEED), 0, 1);
  const coupled = lateral * Math.exp(-rearGrip * (1 - frontShift) * dt);
  const separate = lateral - (front * (0.35 + frontShift) + rear * (0.65 - frontShift)) * dt;
  return coupled + (separate - coupled) * blend;
}

/** Brake force left to tyres already sliding sideways; it is smallest from about 30 degrees of slide. */
export function driftBrakeShare(pedal: number, slipAngle: number): number {
  return 1 / Math.max(1, Math.hypot(pedal, clamp(Math.abs(slipAngle) / 0.5, 0, 1)));
}
