import { CONFIG } from './constants';
import { clamp } from './utils';

export function driftLateralSpeed(
  forward: number, lateral: number, steer: number, axleSpeed: number,
  frontGrip: number, rearGrip: number, lateralLimit: number, dt: number, frontShift = 0,
): number {
  const cos = Math.cos(steer);
  const frontSlip = (lateral + axleSpeed) * cos - forward * Math.sin(steer);
  const rearSlip = lateral - axleSpeed;
  const slipRatio = Math.abs(frontSlip) / Math.max(1, Math.abs(forward));
  const front = clamp(frontSlip * frontGrip, -lateralLimit, lateralLimit) * cos / (1 + 3 * slipRatio * slipRatio);
  const rear = clamp(rearSlip * rearGrip, -lateralLimit, lateralLimit);
  const blend = clamp((Math.abs(forward) - CONFIG.DRIFT_SUSTAIN_SPEED) / (CONFIG.DRIFT_FULL_SPEED - CONFIG.DRIFT_SUSTAIN_SPEED), 0, 1);
  const coupled = lateral * Math.exp(-rearGrip * (1 - frontShift) * dt);
  const separate = lateral - (front * (0.35 + frontShift) + rear * (0.65 - frontShift)) * dt;
  return coupled + (separate - coupled) * blend;
}
