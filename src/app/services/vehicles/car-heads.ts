import type { VehicleType } from '../../models/types';
import type { Lens } from './car-rears';

const lamp = (x: number, y: number, z: number, w: number, h: number): Lens => ({ x, y, z, w, h });

/** Left headlamp as it stands when lit, pop-up lamps raised. Twin lamps count as one lens. The right one mirrors it. Measure again when a model is replaced. */
export const CAR_HEADS: Record<VehicleType, Lens> = {
  sedan: lamp(0.685, 0.705, 2.17, 0.265, 0.08),
  taxi: lamp(0.685, 0.705, 2.17, 0.265, 0.08),
  hatch: lamp(0.66, 0.655, 1.97, 0.205, 0.09),
  muscle: lamp(0.78, 0.695, 2.44, 0.15, 0.07),
  pickup: lamp(0.815, 0.735, 2.42, 0.135, 0.1),
  kaido: lamp(0.7, 0.67, 1.97, 0.2, 0.1),
  fuoco: lamp(0.685, 0.575, 1.97, 0.185, 0.06),
  ronin: lamp(0.665, 0.625, 2.05, 0.245, 0.1),
  shogun: lamp(0.66, 0.655, 2.05, 0.19, 0.085),
  charger69: lamp(0.8, 0.665, 2.39, 0.195, 0.095),
  tofu86: lamp(0.595, 0.725, 2.09, 0.135, 0.09),
  countach: lamp(0.695, 0.5, 2.05, 0.16, 0.05),
  dmc: lamp(0.535, 0.59, 2.12, 0.195, 0.05),
  esprit: lamp(0.62, 0.625, 2.01, 0.265, 0.065),
  kanjo: lamp(0.665, 0.7, 1.87, 0.15, 0.105),
  apex: lamp(0.675, 0.74, 1.95, 0.125, 0.1),
  powerrage: lamp(0.715, 0.695, 1.95, 0.195, 0.075),
  ttrs: lamp(0.76, 0.68, 1.97, 0.195, 0.085),
  ttrscup: lamp(0.785, 0.69, 1.95, 0.2, 0.09),
  bavarian: lamp(0.68, 0.66, 2.15, 0.155, 0.065),
  kansainx: lamp(0.64, 0.685, 2.03, 0.175, 0.07),
  gol: lamp(0.54, 0.675, 1.95, 0.2, 0.08),
  chevette: lamp(0.845, 0.68, 2.11, 0.12, 0.115),
  escort: lamp(0.615, 0.655, 2.14, 0.21, 0.08),
  delta: lamp(0.61, 0.675, 1.94, 0.17, 0.085),
  deora: lamp(0.755, 0.905, 2.32, 0.145, 0.07),
  mach6: lamp(0.82, 0.6, 1.85, 0.05, 0.11),
  van: lamp(0.775, 0.96, 2.51, 0.12, 0.13),
  truck: lamp(0.925, 0.945, 4.36, 0.18, 0.19),
  semi: lamp(0.925, 0.945, 2.71, 0.18, 0.19),
  bus: lamp(1.12, 0.89, 5.71, 0.185, 0.13),
  interceptor: lamp(0.625, 0.995, 2.13, 0.23, 0.08),
  'interceptor-c5': lamp(0.69, 0.685, 1.94, 0.21, 0.07),
  swat: lamp(0.625, 1.035, 2.13, 0.23, 0.08),
  moto: lamp(0, 0.945, 0.73, 0.1, 0.1),
  superbike: lamp(0.14, 0.855, 0.78, 0.085, 0.06),
};

const shape = ({ w, h }: Lens) => w / h;

/** How wide a lens throws its light, 1 for the approved lamp of the Bavarian: a round one makes a tight pool, a slim one a broad sheet. */
export function beamSpread(lens: Lens): number {
  return Math.min(1.3, Math.max(.7, Math.sqrt(shape(lens) / shape(CAR_HEADS.bavarian))));
}
