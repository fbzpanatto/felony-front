import { clamp } from './utils';

export function rearWheelspin(
  pedal: number, driveAcceleration: number, tractionLimit: number,
  frontShift: number, allWheelDrive: boolean,
): number {
  const rearCapacity = Math.max(0.01, tractionLimit * (0.5 - frontShift));
  const driveShare = allWheelDrive ? 0.5 : 1;
  const load = clamp(driveAcceleration * driveShare / rearCapacity, 0, 1.5);
  return pedal * (0.55 + 0.45 * load);
}
