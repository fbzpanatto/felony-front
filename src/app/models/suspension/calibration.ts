import type { VehicleSpec, VehicleType } from '../types';
import { clamp } from '../utils';

// Game tuning, not manufacturer data. Axle frequencies are in Hz, travel in metres.
type Setup = readonly [frontShare: number, frontKg: number, rearKg: number,
  frontHz: number, rearHz: number, dampingRatio: number, bump: number];

export const suspensionSetups: Readonly<Record<VehicleType, Setup>> = {
  sedan:            [.59, 36, 30, 1.42, 1.55, .69, .105],
  hatch:            [.60, 38, 32, 1.54, 1.68, .66, .095],
  taxi:             [.57, 42, 39, 1.32, 1.45, .71, .120],
  muscle:           [.55, 47, 49, 1.63, 1.72, .65, .095],
  pickup:           [.57, 58, 72, 1.32, 1.56, .65, .155],
  kaido:            [.56, 45, 42, 1.92, 2.04, .71, .080],
  fuoco:            [.43, 38, 44, 2.05, 2.20, .72, .068],
  ronin:            [.54, 43, 44, 1.85, 2.01, .69, .082],
  shogun:           [.53, 36, 38, 1.80, 1.94, .65, .085],
  charger69:        [.56, 45, 55, 1.36, 1.49, .59, .120],
  tofu86:           [.53, 27, 32, 1.65, 1.82, .62, .090],
  countach:         [.43, 41, 48, 1.87, 2.00, .65, .077],
  dmc:              [.37, 32, 42, 1.42, 1.58, .62, .102],
  esprit:           [.42, 33, 39, 1.76, 1.94, .68, .080],
  kanjo:            [.61, 39, 32, 1.88, 2.01, .69, .083],
  apex:             [.52, 36, 38, 2.08, 2.21, .71, .070],
  powerrage:        [.50, 36, 37, 2.01, 2.18, .68, .075],
  ttrs:             [.59, 44, 39, 1.95, 2.10, .70, .078],
  ttrscup:          [.58, 38, 33, 2.52, 2.67, .77, .055],
  deora:            [.42, 38, 46, 2.05, 2.20, .72, .070],
  mach6:            [.45, 34, 38, 2.45, 2.60, .76, .062],
  bavarian:         [.52, 36, 37, 1.80, 1.94, .68, .089],
  kansainx:         [.52, 32, 34, 1.77, 1.96, .64, .087],
  gol:              [.61, 28, 23, 1.52, 1.68, .64, .107],
  chevette:         [.52, 26, 31, 1.43, 1.62, .60, .110],
  escort:           [.54, 42, 39, 1.72, 1.88, .74, .155],
  delta:            [.58, 44, 40, 1.62, 1.79, .71, .165],
  van:              [.53, 62, 70, 1.30, 1.50, .69, .140],
  truck:            [.42, 145, 125, 1.25, 1.46, .70, .175],
  semi:             [.40, 172, 143, 1.28, 1.52, .72, .170],
  bus:              [.38, 200, 290, 1.12, 1.22, .76, .180],
  interceptor:      [.55, 43, 40, 1.82, 1.94, .71, .101],
  'interceptor-c5': [.51, 39, 41, 2.08, 2.19, .73, .079],
  swat:             [.51, 156, 163, 1.42, 1.58, .74, .160],
  moto:             [.48, 13, 18, 1.74, 1.91, .66, .121],
  superbike:        [.52, 12, 16, 2.04, 2.23, .72, .103],
};

export function cornerSetup(type: VehicleType, spec: VehicleSpec, front: boolean, count: number) {
  const [share, frontKg, rearKg, frontHz, rearHz, dampingRatio, travel] = suspensionSetups[type];
  const total = spec.mass * 1000 * (front ? share : 1 - share) / count;
  const unsprung = Math.min(total * .32, front ? frontKg : rearKg);
  const sprung = total - unsprung;
  const tune = spec.suspensionTuning;
  const firmness = front ? tune?.frontSpring : tune?.rearSpring;
  const omega = 2 * Math.PI * (front ? frontHz : rearHz) * Math.sqrt(firmness ?? 1);
  const bump = travel * clamp(tune?.heightScale ?? 1, .7, 1.3);
  const damping = 2 * dampingRatio * omega * sprung;
  return {
    sprung, unsprung, bump, droop: travel * 1.18,
    spring: sprung * omega ** 2, compression: damping * .84, rebound: damping * 1.16,
    staticLoad: total * 9.81, tyreSpring: total * 9.81 / (spec.cls === 'heavy' ? .026 : .016),
    tyreDamper: unsprung * 8,
  };
}

export type CornerSetup = ReturnType<typeof cornerSetup>;
