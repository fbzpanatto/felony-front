import { CONFIG } from './constants';
import { clamp, wrapAngle } from './utils';
import type { Vehicle } from './vehicle';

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

/** How far a slide is from gripping again: 0 closing on straight, 1 fully open. */
function slideOpen(opening: number): number {
  return clamp((opening - CONFIG.DRIFT_HOOK_SLIP) / CONFIG.DRIFT_HOOK_RANGE, 0, 1);
}

/** Slide angle the wheel asks for, as a share of the car's drift angle. A slide closing on straight grips again unless the wheel turns in. */
export function driftShape(turnIn: number, opening: number): number {
  const slide = slideOpen(opening);
  const neutral = CONFIG.DRIFT_NEUTRAL * Math.max(slide, clamp(turnIn / CONFIG.DRIFT_HOOK_STEER, 0, 1));
  return neutral + turnIn * (turnIn >= 0 ? CONFIG.DRIFT_TURN_IN - neutral : neutral - CONFIG.DRIFT_COUNTER);
}

function slideOpening({ slipAngle, driftSide }: Vehicle, yawRate: number): number {
  return driftSide * (slipAngle + CONFIG.DRIFT_HOOK_LOOKAHEAD * yawRate);
}

/** Front wheel against the car's path instead of its body, as far as the slide is open; absent while the stick only asks for an angle. */
export function driftFrontWheel(vehicle: Vehicle, yawRate: number): number | undefined {
  if (!CONFIG.DRIFT_FRONT_PULL) return undefined;
  return clamp(vehicle.steer + vehicle.slipAngle * slideOpen(slideOpening(vehicle, yawRate)), -1.2, 1.2);
}

/**
 * Slide angle the body heads for, in radians. With DRIFT_FRONT_PULL the front wheels drag the nose towards where they
 * really point, so a centred wheel keeps opening the slide and only countersteer holds it.
 */
export function driftTarget(vehicle: Vehicle, player: boolean, turnIn: number, looseness: number, yawRate: number): number {
  const { driftSide: side, driftThrottle: throttle } = vehicle;
  const opening = slideOpening(vehicle, yawRate);
  const front = player ? driftFrontWheel(vehicle, yawRate) : undefined;
  if (front === undefined) return side * CONFIG.DRIFT_ANGLE * looseness * (0.6 + 0.6 * throttle) * driftShape(turnIn, opening);
  const wanted = side * CONFIG.DRIFT_FRONT_HOLD * looseness * (0.6 + 0.4 * throttle) * slideOpen(opening) + CONFIG.DRIFT_FRONT_PULL * front;
  return vehicle.slipAngle + CONFIG.DRIFT_FRONT_RESPONSE * (wanted - vehicle.slipAngle);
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
