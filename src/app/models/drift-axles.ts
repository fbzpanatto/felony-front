import { CONFIG } from './constants';
import { clamp, wrapAngle } from './utils';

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

/** Slide angle the wheel asks for, as a share of the car's drift angle. A slide closing on straight grips again unless the wheel turns in. */
export function driftShape(turnIn: number, opening: number): number {
  const slide = clamp((opening - CONFIG.DRIFT_HOOK_SLIP) / CONFIG.DRIFT_HOOK_RANGE, 0, 1);
  const neutral = CONFIG.DRIFT_NEUTRAL * Math.max(slide, clamp(turnIn / CONFIG.DRIFT_HOOK_STEER, 0, 1));
  return neutral + turnIn * (turnIn >= 0 ? CONFIG.DRIFT_TURN_IN - neutral : neutral - CONFIG.DRIFT_COUNTER);
}

/** Brake force left to tyres already sliding sideways; it is smallest from about 30 degrees of slide. */
export function driftBrakeShare(pedal: number, slipAngle: number): number {
  return 1 / Math.max(1, Math.hypot(pedal, clamp(Math.abs(slipAngle) / 0.5, 0, 1)));
}

/** How far past the tyres' hold (`lateral`, m/s²) the car's path would turn in this tick. */
export function driftPathExcess(velocity: { x: number; y: number }, heading: number, lateral: number, dt: number): number {
  const turn = wrapAngle(heading - Math.atan2(velocity.x, velocity.y));
  const held = CONFIG.DRIFT_PATH_GRIP * lateral / Math.max(1, Math.hypot(velocity.x, velocity.y)) * dt;
  return turn - clamp(turn, -held, held);
}
