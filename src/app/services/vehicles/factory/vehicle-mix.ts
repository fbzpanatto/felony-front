import { VAN_ORANGE } from '../../../models/vehicle-liveries';
import { VehicleType } from '../../../models/types';

export const MUSCLE_COBRA_PAINT = 0x1846a6;
export const SEDAN_PALETTE = [0x1a1d22, 0xbcc0d3, 0x8b9096, 0xc02a2a] as const;

export interface PrewarmTarget {
  type: VehicleType;
  color: number;
  variant: number;
  liveryId?: number;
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
  tofu86:    [0xf2f4f7, 0xc02a2a, 0x1f5fbf, 0x1a1d22],
  sedan:     SEDAN_PALETTE,
  hatch:     [0xcbcbce, 0xc02a2a, 0x1f5fbf, 0x1a1d22, 0x2f7a45],
  pickup:    [0x1f57db, 0xc02a2a, 0x1a1d22, 0xe07a1f, 0x2f9a45],
  shogun:    [0x0634b4, 0x0b8a9e, 0x4a2bb8, 0x7a1fa8],
  dmc:       [0xc2c7cc, 0xc02a2a, 0x1f5fbf, 0x2f7a45, 0x1a1d22],
  moto:      [0xeca812, 0xd01f2f, 0x1f5fe0, 0x2f9a45],
  countach:  [0xf8c701, 0xc02a2a, 0x1f5fbf, 0x2f9a45],
  charger69: [0xf05204, 0x1f5fbf, 0x2f9a45, 0x7a1fa8, 0xf2c200],
  fuoco:     [0xe80810, 0x7a1fa8, 0x1f5fbf, 0x2f9a45],
  ronin:     [0xd52029, 0xf07a10, 0x1f5fbf, 0x2f9a45],
  kansainx:  [0xe6e6e8, 0x1b3f8f, 0xe07a1f, 0x2f7a45],
  esprit:    [0x1537ab, 0x4f7a1f, 0x1f5c50, 0x1d5a66, 0x1f5c34],
  taxi:      [0xffd23f],
  van: [VAN_ORANGE],
  muscle:    [MUSCLE_COBRA_PAINT, 0xd1d1d1, 0xc02a2a, 0x1f5fbf, 0x1a1d22, 0xd9661f, 0x2f6b45, 0xe2b52a],
  kanjo:     [0x62b123, 0x1f5fbf, 0xc02a2a, 0x1a1d22],
  kaido:     [0xb6070c, 0x1f5fe0, 0x0b8a9e, 0x7a1fa8, 0xc4cbd6],
  apex:      [0xc2382f, 0xc4cbd6, 0xd32f2f, 0x1f5fbf, 0xf2c200, 0x2f7a45],
  bavarian:  [0x246caa, 0xb8bcc4, 0xc02a2a, 0x1a1d22, 0xf2c200],
  delta:     [0x21508f, 0xb52e31, 0xcacbd0],
  gol:       [0x255ac2, 0xc02a2a, 0x1a1d22],
  escort:    [0xd8dadd, 0xc02a2a, 0x1f5fbf, 0x1a1d22, 0x2f6b45],
};

export const LIVERY_TYPES: Readonly<Partial<Record<VehicleType, number>>> = {
  truck: 10,
  semi: 0,
  bus: 7,
};

export const POLICE_PREWARM: ReadonlyArray<readonly [VehicleType, number]> = [
  ['interceptor', 0x161b2e],
];


export const CIVIL_MIX: ReadonlyArray<readonly [VehicleType, number]> = [
  ['sedan', 20], ['hatch', 16], ['muscle', 6], ['taxi', 9],
  ['pickup', 11], ['van', 12], ['bus', 5], ['truck', 5], ['semi', 2], ['moto', 7],
  ['kaido', 1], ['fuoco', 1], ['ronin', 1], ['apex', 1],
  ['shogun', 2], ['charger69', 2], ['tofu86', 3], ['countach', 1], ['dmc', 2],
  ['esprit', 2], ['kanjo', 2], ['kansainx', 1], ['bavarian', 2], ['escort', 2], ['gol', 4], ['delta', 1]
];

const CIVIL_TOTAL: number = CIVIL_MIX.reduce((sum, [, weight]) => sum + weight, 0);
const CIVIL_COLOR_TOTAL: number = CIVIL_COLOR_MIX.reduce((sum, [, peso]) => sum + peso, 0);

export function randomTrafficType(): VehicleType {
  let r = Math.random() * CIVIL_TOTAL;
  for (const [type, weight] of CIVIL_MIX) {
    r -= weight;
    if (r <= 0) return type;
  }
  return 'sedan';
}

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
  if (type === 'muscle') return MUSCLE_COBRA_PAINT;
  const fixas = FIXED_COLORS[type];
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
    if (LIVERY_TYPES[type] !== undefined) continue;
    const variacao = variantFor(type);
    for (const cor of coresDeUmTipo(type)) alvos.push({ type, color: cor, variant: variacao });
  }

  for (const [type, quantas] of Object.entries(LIVERY_TYPES)) {
    const t = type as VehicleType;
    for (let id = 0; id < (quantas as number); id++) {
      alvos.push({ type: t, color: 0, variant: variantFor(t), liveryId: id });
    }
  }

  for (const [type, cor] of POLICE_PREWARM) {
    alvos.push({ type, color: cor, variant: variantFor(type) });
  }

  return alvos;
}
