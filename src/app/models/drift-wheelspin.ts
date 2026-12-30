import { suspensionSetups } from './suspension/calibration';
import { clamp } from './utils';
import { looseRearWheels } from './caster-wheels';
import type { VehicleSpec } from './types';
import type { Vehicle } from './vehicle';

export function rearWheelspin(
  pedal: number, driveAcceleration: number, tractionLimit: number,
  frontShift: number, allWheelDrive: boolean, differential = 1,
): number {
  const rearCapacity = Math.max(0.01, tractionLimit * (0.5 - frontShift));
  const driveShare = allWheelDrive ? 0.5 : 1;
  const load = clamp(driveAcceleration * driveShare / rearCapacity, 0, 1.5);
  return pedal * Math.min(1.225, (0.55 + 0.45 * load) * differential);
}

/** Road speed at which a launching tyre has caught up, m/s. */
const HOOKED_UP = 16;

/**
 * How visibly the driven tyres spin while the car pulls straight: 0 hooked up, 1 lit up. The catalog launch already is what
 * the tyres deliver, so this feeds smoke, sound and revs only.
 */
export function launchWheelspin({ spec, type, wheelbase, speed }: Vehicle, drive: number, throttle: number, grip: number): number {
  if (spec.cls === 'heavy' || !throttle) return 0;
  const mu = 1.2 * (spec.maxLateralG || 0.8) * grip;
  const front = suspensionSetups[type][0];
  const shift = mu * 0.38 * spec.hgt / wheelbase;
  const share = spec.drivetrain === 'awd' ? 1 : spec.drivetrain === 'fwd' ? front / (1 + shift) : (1 - front) / Math.max(0.2, 1 - shift);
  const excess = throttle * drive / Math.max(0.1, mu * share * 9.81) - 0.9;
  return clamp(excess / 0.35, 0, 1) * clamp(1 - speed / HOOKED_UP, 0, 1);
}

/** Tyres that smoke, mark the road and squeal: a drift, a lit launch or wheels dragged by the handbrake. */
export function sliding(car: Pick<Vehicle, 'drifting' | 'wheelspin' | 'rearLocked' | 'speed'>): boolean {
  return car.drifting || car.wheelspin > 0.25 || car.rearLocked && Math.abs(car.speed) > 2;
}

/** How much of the usual smoke a slide makes. A tyre that turns with the slide hardly scrubs. */
export function smokeShare(car: Pick<Vehicle, 'type'>): number {
  return looseRearWheels(car) ? 0.45 : 1;
}

export function drivenAxle(drivetrain: VehicleSpec['drivetrain'], front: boolean): boolean {
  return drivetrain === 'awd' || front === (drivetrain === 'fwd');
}
