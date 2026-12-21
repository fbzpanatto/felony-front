import type { SpecialPaintType } from './traffic-brands';
import type { VehicleType } from './types';
export { hasSpecialPaint, type SpecialPaintType } from './traffic-brands';

export const PAINT = {
  white: 0xf2f4f7, black: 0x1a1d22, silver: 0xcbcbce, graphite: 0x505963,
  red: 0xe80810, orange: 0xf05204, yellow: 0xffde12, green: 0x20824a,
  blue: 0x1f5fbf, purple: 0x7a1fa8, pink: 0xe65e98, brown: 0x805038,
  sky: 0x76bce5, lime: 0x91d526, wine: 0x801d39, gold: 0xc6983b,
} as const;

type Paint = typeof PAINT[keyof typeof PAINT];
type Palette = readonly [Paint, Paint, Paint, Paint];

export const BAVARIAN_SPECIAL = 0xb8bcc4;
export const SPECIAL_PAINTS = {
  bavarian: BAVARIAN_SPECIAL, kaido: 0xc4cbd6, delta: 0x21508f, escort: 0xd8dadd,
  kanjo: 0x62b123, esprit: 0x1537ab, kansainx: 0xe6e6e8, shogun: 0x0634b4, moto: PAINT.yellow, tofu86: 0xf7f6ee,
} as const satisfies Record<SpecialPaintType, number>;

const sportSolids = [PAINT.blue, PAINT.red, PAINT.white, PAINT.black] as const;

export const SUPERBIKE_SOLID_PAINTS = [PAINT.red, PAINT.blue, PAINT.white, PAINT.black] as const;
export const SUPERBIKE_RACE_PAINTS = [PAINT.orange, PAINT.sky, PAINT.lime, PAINT.purple, PAINT.yellow] as const;

type FactoryPaints = Partial<Record<Exclude<VehicleType, 'superbike'>, Palette>> & {
  superbike: readonly [...Palette, ...typeof SUPERBIKE_RACE_PAINTS];
};

export const VEHICLE_PAINTS = {
  bavarian: sportSolids, kaido: sportSolids, delta: sportSolids, escort: sportSolids,
  kanjo: sportSolids, esprit: sportSolids, kansainx: sportSolids, shogun: sportSolids,
  charger69: [PAINT.orange, PAINT.black, PAINT.yellow, PAINT.white],
  pickup: [PAINT.blue, PAINT.red, PAINT.black, PAINT.graphite],
  tofu86: [PAINT.white, PAINT.black, PAINT.blue, PAINT.graphite],
  fuoco: [PAINT.red, PAINT.yellow, PAINT.blue, PAINT.black],
  countach: [PAINT.gold, PAINT.purple, PAINT.wine, PAINT.green],
  sedan: [PAINT.black, PAINT.white, PAINT.silver, PAINT.red],
  hatch: [PAINT.silver, PAINT.red, PAINT.blue, PAINT.pink],
  gol: [PAINT.blue, PAINT.wine, PAINT.brown, PAINT.sky],
  ttrs: [PAINT.blue, PAINT.red, PAINT.yellow, PAINT.graphite],
  moto: [PAINT.blue, PAINT.lime, PAINT.red, PAINT.black],
  superbike: [...SUPERBIKE_SOLID_PAINTS, ...SUPERBIKE_RACE_PAINTS],
  bus: [PAINT.blue, PAINT.gold, PAINT.graphite, PAINT.red],
  van: [PAINT.orange, PAINT.white, PAINT.blue, PAINT.graphite],
} as const satisfies FactoryPaints;
