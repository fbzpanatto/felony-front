import { clamp } from './utils';
import type { Vehicle } from './vehicle';

export const SUSPENSION_TRAVEL = { pitchLimit: .040, rollLimit: .065 } as const;
export const BIKE_LEAN_LIMIT = .13;
const BIKE_LEAN_PER_G = .085;
const BOOST_SQUAT_ACCEL = 2.86;

export function updatePitch(vehicle: Vehicle, accelReal: number, throttle: number): void {
  if (!vehicle.suspension) return;
  const squat = vehicle.speedMult > 1 ? BOOST_SQUAT_ACCEL * throttle : 0;
  vehicle.suspension.longitudinal = accelReal + 9.81 * vehicle.roadGrade + squat;
}

export function updateRoll(vehicle: Vehicle, yaw: number, isBike: boolean, dt: number): void {
  const lateral = yaw * vehicle.speed + vehicle.lateral * .6;
  const load = vehicle.drifting && vehicle.driftSide !== 0 ? Math.abs(lateral) * vehicle.driftSide : lateral;
  if (!isBike) {
    if (vehicle.suspension) vehicle.suspension.lateral = load;
    return;
  }
  const lean = clamp(load / 9.81 * BIKE_LEAN_PER_G * -1.6, -BIKE_LEAN_LIMIT, BIKE_LEAN_LIMIT);
  vehicle.roll += (lean - vehicle.roll) * 8 * dt;
}
