import { CONFIG } from './constants';
import { clamp } from './utils';

/** Share of the front wheel lock the tyres can use at this speed, so the whole stick shapes the corner. */
export function steerReach(speed: number, wheelbase: number, lateralG: number, lock: number): number {
  const tightest = Math.atan(CONFIG.STEER_REACH * lateralG * 9.81 * wheelbase / Math.max(1, speed * speed));
  return Math.min(1, tightest / lock);
}

/** The middle of the stick softens at low speed, so a held stick does not tighten the corner under braking. */
export function steerSoft(share: number, speed: number): number {
  const slow = clamp((CONFIG.STEER_SOFT_END - speed) / (CONFIG.STEER_SOFT_END - CONFIG.STEER_SOFT_START), 0, 1);
  return Math.min(1, Math.abs(share)) ** (CONFIG.STEER_SOFT * slow);
}

/** The front tyres turn the car's mass, so the nose takes time to follow the wheel. `lateral` is their grip in m/s². */
export function yawStep(rate: number, wanted: number, speed: number, lateral: number, wheelbase: number, dt: number): number {
  const follow = 1 - Math.exp(-dt / (CONFIG.YAW_RESPONSE * clamp((speed - 2) / 12, 0.01, 1)));
  const push = CONFIG.YAW_PUSH * lateral / wheelbase * dt;
  return rate + clamp((wanted - rate) * follow, -push, push);
}
