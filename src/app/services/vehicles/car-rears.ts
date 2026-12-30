import type { VehicleType } from '../../models/types';
import type { Vehicle } from '../../models/vehicle';

/** Exhaust mouth in body metres (+x is the car's left): centre and outer radius. */
export type Tip = readonly [x: number, y: number, z: number, r: number];
export type Metal = 'steel' | 'chrome' | 'black' | 'titanium';

export interface Exhaust {
  readonly tips: readonly Tip[];
  /** Where the gas leaves. A side component always points away from the car. Straight back when left out. */
  readonly aim?: readonly [out: number, up: number, ahead: number];
  /** Pipe the game builds, because the model has none or only a painted disc. */
  readonly made?: { readonly metal: Metal; readonly length: number; readonly shield?: true };
}

/** Red lens in body metres: centre and half its size. */
export interface Lens { readonly x: number; readonly y: number; readonly z: number; readonly w: number; readonly h: number }

interface Rear { readonly exhaust: Exhaust; readonly tail: readonly Lens[] }

const pair = (x: number, y: number, z: number, r: number): Tip[] => [[x, y, z, r], [-x, y, z, r]];
const lamps = (x: number, y: number, z: number, w: number, h: number): Lens[] => [{ x, y, z, w, h }, { x: -x, y, z, w, h }];

const passenger: Rear = { exhaust: { tips: [[-0.46, 0.33, -2.41, 0.075]] }, tail: lamps(0.62, 0.87, -2.32, 0.27, 0.08) };

/** Measured on the installed models. Measure again when a model is replaced. */
export const CAR_REARS: Record<VehicleType, Rear> = {
  sedan: passenger,
  taxi: passenger,
  hatch: {
    exhaust: { tips: [[-0.39, 0.255, -2.27, 0.05]], made: { metal: 'steel', length: 0.3 } },
    tail: lamps(0.72, 0.74, -2.03, 0.125, 0.09),
  },
  muscle: {
    exhaust: { tips: pair(0.62, 0.215, -2.5, 0.056), made: { metal: 'chrome', length: 1 } },
    tail: lamps(0.69, 0.85, -2.43, 0.195, 0.075),
  },
  pickup: { exhaust: { tips: [[-0.755, 0.275, -2.37, 0.05]] }, tail: lamps(1.01, 0.76, -2.5, 0.105, 0.115) },
  kaido: {
    exhaust: { tips: [[0.45, 0.26, -2.37, 0.07]], made: { metal: 'titanium', length: 0.9 } },
    tail: [...lamps(0.72, 0.86, -2.19, 0.085, 0.08), ...lamps(0.52, 0.81, -2.25, 0.07, 0.065)],
  },
  fuoco: { exhaust: { tips: pair(0.07, 0.33, -2.29, 0.05) }, tail: lamps(0.65, 0.71, -2.23, 0.21, 0.075) },
  ronin: {
    exhaust: { tips: pair(0.43, 0.255, -2.36, 0.066), made: { metal: 'titanium', length: 0.4 } },
    tail: [...lamps(0.61, 0.83, -2.17, 0.075, 0.055), ...lamps(0.38, 0.84, -2.25, 0.1, 0.06)],
  },
  shogun: {
    exhaust: { tips: pair(0.45, 0.215, -2.38, 0.068), made: { metal: 'steel', length: 0.4 } },
    tail: lamps(0.695, 0.86, -2.17, 0.145, 0.12),
  },
  charger69: { exhaust: { tips: pair(0.6, 0.275, -2.39, 0.055) }, tail: lamps(0.66, 0.76, -2.43, 0.235, 0.06) },
  tofu86: {
    exhaust: { tips: [[-0.55, 0.205, -2.17, 0.042]], made: { metal: 'steel', length: 1 } },
    tail: lamps(0.58, 0.68, -2.1, 0.26, 0.075),
  },
  countach: { exhaust: { tips: pair(0.07, 0.31, -2.21, 0.055) }, tail: lamps(0.42, 0.75, -2.24, 0.42, 0.045) },
  dmc: {
    exhaust: { tips: pair(0.5, 0.31, -2.16, 0.05), made: { metal: 'chrome', length: 0.7 } },
    tail: lamps(0.45, 0.83, -2.09, 0.305, 0.085),
  },
  esprit: { exhaust: { tips: [[0.58, 0.25, -2.26, 0.045]] }, tail: lamps(0.635, 0.82, -2.07, 0.19, 0.075) },
  kanjo: {
    exhaust: { tips: [[0.425, 0.31, -2.36, 0.07], [-0.412, 0.31, -2.36, 0.07]], made: { metal: 'steel', length: 0.35 } },
    tail: lamps(0.67, 0.87, -1.92, 0.16, 0.08),
  },
  apex: {
    exhaust: { tips: [...pair(0.68, 0.265, -2.12, 0.04), ...pair(0.57, 0.265, -2.12, 0.04)] },
    tail: [...lamps(0.73, 0.73, -2.1, 0.055, 0.055), ...lamps(0.58, 0.73, -2.14, 0.055, 0.055)],
  },
  powerrage: {
    exhaust: { tips: pair(0.075, 0.3, -2.15, 0.057), made: { metal: 'titanium', length: 0.5 } },
    tail: lamps(0.54, 0.81, -2.18, 0.08, 0.085),
  },
  ttrs: { exhaust: { tips: pair(0.63, 0.255, -2.22, 0.055) }, tail: lamps(0.75, 0.83, -1.98, 0.18, 0.065) },
  ttrscup: { exhaust: { tips: pair(0.63, 0.26, -2.22, 0.06) }, tail: lamps(0.75, 0.82, -2, 0.175, 0.06) },
  bavarian: { exhaust: { tips: pair(0.49, 0.22, -2.4, 0.065) }, tail: lamps(0.64, 0.77, -2.23, 0.225, 0.075) },
  deora: {
    exhaust: { tips: [...pair(0.13, 0.5, -2.45, 0.06), ...pair(0.39, 0.5, -2.45, 0.06)] },
    tail: [...lamps(0.785, 0.907, -2.37, 0.085, 0.112), ...lamps(0.61, 0.89, -2.42, 0.062, 0.08)],
  },
  mach6: {
    exhaust: { tips: [[0, 0.449, -2.36, 0.1]] },
    // The two small lamps share one lens: the light trail follows two lamps on each side.
    tail: [...lamps(0.725, 0.492, -2.31, 0.028, 0.028), ...lamps(0.68, 0.379, -2.235, 0.024, 0.05)],
  },
  kansainx: {
    exhaust: { tips: pair(0.54, 0.255, -2.29, 0.05) },
    tail: [...lamps(0.63, 0.84, -2.12, 0.06, 0.055), ...lamps(0.46, 0.83, -2.15, 0.05, 0.045)],
  },
  gol: {
    exhaust: { tips: [[-0.55, 0.185, -2, 0.036]], made: { metal: 'steel', length: 0.9 } },
    tail: lamps(0.63, 0.67, -1.92, 0.265, 0.08),
  },
  chevette: {
    exhaust: { tips: [[-0.55, 0.245, -2.18, 0.036]], made: { metal: 'chrome', length: 0.8 } },
    tail: lamps(0.7, 0.78, -2.21, 0.285, 0.055),
  },
  escort: {
    exhaust: { tips: [[0.55, 0.245, -2.28, 0.056]], made: { metal: 'steel', length: 0.4 } },
    tail: lamps(0.665, 0.75, -2.17, 0.215, 0.11),
  },
  delta: {
    exhaust: { tips: [[0.5, 0.25, -2.12, 0.05]], made: { metal: 'steel', length: 0.4 } },
    tail: lamps(0.64, 0.79, -2, 0.22, 0.1),
  },
  van: {
    exhaust: { tips: [[-0.5, 0.36, -2.54, 0.042]], made: { metal: 'steel', length: 1.1 } },
    tail: lamps(0.85, 0.98, -2.51, 0.055, 0.16),
  },
  truck: {
    exhaust: { tips: [[1.27, 0.626, 0.345, 0.058]], aim: [0.8, 0, -0.6], made: { metal: 'steel', length: 0.46 } },
    tail: lamps(1.32, 1.71, -5.05, 0.07, 0.15),
  },
  semi: {
    exhaust: { tips: pair(0.95, 3.52, 0.12, 0.07), aim: [0, 1, 0], made: { metal: 'chrome', length: 2.5, shield: true } },
    tail: lamps(0.86, 0.88, -3.47, 0.21, 0.09),
  },
  bus: {
    exhaust: { tips: [[-0.9, 0.27, -5.88, 0.058]], made: { metal: 'black', length: 1.2 } },
    tail: lamps(1.03, 1.28, -5.93, 0.105, 0.185),
  },
  interceptor: {
    exhaust: { tips: pair(0.62, 0.28, -2.22, 0.046), made: { metal: 'steel', length: 0.9 } },
    tail: lamps(0.75, 1.21, -2.06, 0.22, 0.07),
  },
  'interceptor-c5': {
    exhaust: { tips: pair(0.46, 0.305, -2.26, 0.045) },
    tail: [...lamps(0.7, 0.75, -2.13, 0.085, 0.08), ...lamps(0.44, 0.75, -2.22, 0.09, 0.08)],
  },
  swat: {
    exhaust: { tips: pair(0.62, 0.315, -2.22, 0.056), made: { metal: 'black', length: 0.9 } },
    tail: lamps(0.75, 1.25, -2.06, 0.22, 0.07),
  },
  // The nitro of a bike leaves from the marker in `moto/glb.ts`; this is the same mouth, for the pops of the engine.
  moto: { exhaust: { tips: [] }, tail: [{ x: 0, y: 1.24, z: -0.98, w: 0.1, h: 0.04 }] },
  superbike: { exhaust: { tips: [[-0.216, 0.678, -0.5, 0.045]], aim: [0.18, 0.84, -1] }, tail: [{ x: 0, y: 1.03, z: -0.86, w: 0.065, h: 0.03 }] },
};

/** The approved light trail and glow were drawn on this lamp. Other lamps scale from it. */
export const MODEL_LENS = CAR_REARS.bavarian.tail[0];

const TRAILER_TAIL = lamps(1.32, 1.96, -5.95, 0.07, 0.15);

export function tailLenses(vehicle: Pick<Vehicle, 'type' | 'tractor'>): readonly Lens[] {
  return vehicle.tractor ? TRAILER_TAIL : CAR_REARS[vehicle.type].tail;
}
