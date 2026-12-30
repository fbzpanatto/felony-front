import { VAN_BRAND_PAINTS } from '../../../models/vehicle-liveries';
import { hasSpecialPaint, SPECIAL_PAINTS, SUPERBIKE_SOLID_PAINTS, VEHICLE_PAINTS } from '../../../models/vehicle-paints';
import { VehicleType } from '../../../models/types';
import { CIVIL_MIX } from '../../../models/traffic-types';

export { CIVIL_MIX, randomTrafficType } from '../../../models/traffic-types';

export const MUSCLE_COBRA_PAINT = 0x1846a6;
export const SEDAN_PALETTE = VEHICLE_PAINTS.sedan;

export interface PrewarmTarget {
  type: VehicleType;
  color: number;
  variant: number;
  liveryId?: number;
  police?: boolean;
}

export const CIVIL_COLOR_MIX: ReadonlyArray<readonly [number, number]> = [
  [0xf2f4f7, 29],
  [0x1a1d22, 23],
  [0x8b9096, 22],
  [0xc2c7cc,  7],
  [0x1f5fbf,  6],
  [0xc02a2a,  4],
  [0x2f7a45,  2],
  [0xe07a1f,  2],
];

export const FIXED_COLORS: Readonly<Partial<Record<VehicleType, readonly number[]>>> = {
  ...VEHICLE_PAINTS,
  dmc:       [0xa8b0b8],
  ronin:     [0xfa6106],
  taxi:      [0xffd23f],
  muscle:    [MUSCLE_COBRA_PAINT],
  apex:      [0xc2382f],
  powerrage: [0xe3e8f0],
  ttrscup:   [0xffdf12],
  chevette:  [0x2e74b5],
  deora:     [0xf2f4f7],
  mach6:     [0xe2e2e2],
};

export function fixedCarPaint(type: VehicleType): number | undefined {
  const palette = FIXED_COLORS[type];
  return palette?.length === 1 && type !== 'van' ? palette[0] : undefined;
}

export const LIVERY_TYPES: Readonly<Partial<Record<VehicleType, number>>> = {
  truck: 10,
  semi: 0,
};

export const POLICE_PREWARM: ReadonlyArray<readonly [VehicleType, number]> = [
  ['interceptor', 0x161b2e],
  ['interceptor-c5', 0x161b2e],
  ['swat', 0x161b2e],
];


const CIVIL_COLOR_TOTAL: number = CIVIL_COLOR_MIX.reduce((sum, [, peso]) => sum + peso, 0);

export function variantFor(type: VehicleType): number {
  let h = 0;
  for (let i = 0; i < type.length; i++) h = (h * 31 + type.charCodeAt(i)) | 0;
  return Math.abs(h) % 4;
}

export function randomCivilColor(): number {
  let r = Math.random() * CIVIL_COLOR_TOTAL;
  for (const [cor, peso] of CIVIL_COLOR_MIX) {
    r -= peso;
    if (r <= 0) return cor;
  }
  return CIVIL_COLOR_MIX[0][0];
}

export function colorFor(type: VehicleType): number {
  const fixas = type === 'superbike' ? SUPERBIKE_SOLID_PAINTS : FIXED_COLORS[type];
  if (fixas && fixas.length > 0) {
    return fixas.length === 1 ? fixas[0] : fixas[Math.floor(Math.random() * fixas.length)];
  }
  return randomCivilColor();
}

export function coresDeUmTipo(type: VehicleType): readonly number[] {
  return FIXED_COLORS[type] ?? CIVIL_COLOR_MIX.map(([c]) => c);
}

export function buildPrewarmTargets(): PrewarmTarget[] {
  const alvos: PrewarmTarget[] = [];

  for (const [type] of CIVIL_MIX) {
    if (LIVERY_TYPES[type]) continue;
    const variacao = variantFor(type);
    for (const cor of coresDeUmTipo(type)) alvos.push({ type, color: cor, variant: variacao });
    if (hasSpecialPaint(type)) alvos.push({ type, color: SPECIAL_PAINTS[type], variant: variacao });
    if (type === 'van') alvos.push({ type, color: VAN_BRAND_PAINTS[0], variant: variacao });
  }

  for (const [type, quantas] of Object.entries(LIVERY_TYPES)) {
    const t = type as VehicleType;
    for (let id = 0; id < (quantas as number); id++) {
      alvos.push({ type: t, color: 0, variant: variantFor(t), liveryId: id });
    }
  }

  for (const [type, cor] of POLICE_PREWARM) {
    alvos.push({ type, color: cor, variant: variantFor(type), police: true });
  }

  return alvos;
}
