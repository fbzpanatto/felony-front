import type { VehicleSpec, VehicleType } from './types';

export const ORGANIC_LATERAL_G: Readonly<Record<VehicleType, number>> = {
  kaido: 0.89,
  interceptor: 2.55,
  kanjo: 0.88,
  fuoco: 1.01,
  countach: 0.95,
  ronin: 0.95,
  apex: 0.99,
  kansainx: 0.88,
  delta: 0.89,
  gol: 0.79,
  escort: 0.86,
  dmc: 0.77,
  // Related trims, period tires or vehicle-class estimates.
  sedan: 0.77,
  hatch: 0.78,
  shogun: 0.90,
  bavarian: 0.94,
  esprit: 0.88,
  tofu86: 0.78,
  muscle: 0.72,
  charger69: 0.70,
  moto: 1.00,
  taxi: 0.75,
  pickup: 0.72,
  van: 0.68,
  truck: 0.45,
  semi: 0.38,
  bus: 0.48,
  swat: 0.55,
};

// Unladen mass in tonnes. Semi acceleration and braking calibrated with the 12 t trailer.
export const ORGANIC_FACTORY_SPECS: Readonly<Partial<Record<VehicleType, Partial<Pick<VehicleSpec, 'mass' | 'accel' | 'brake' | 'maxSpeed' | 'grip'>>>>> = {
  interceptor: { accel: 7.8125, brake: 25.74, maxSpeed: 54, grip: 33 },
  sedan: { accel: 5.4 },
  tofu86: { accel: 5.6 },
  hatch: { mass: 1.15, accel: 4.6, brake: 8.116 },
  taxi: { mass: 1.84, accel: 4.503, brake: 7.199 },
  pickup: { mass: 2.16, accel: 4.62, brake: 6.618 },
  van: { mass: 2.35, accel: 5.05, brake: 5.691 },
  truck: { mass: 8.2, accel: 1.938, brake: 4.764 },
  semi: { mass: 8.1, accel: 2.593, brake: 5.944 },
  bus: { mass: 12.2, accel: 1.896, brake: 4.904 },
  swat: { mass: 7.94, accel: 2.303, brake: 4.94 },
};
