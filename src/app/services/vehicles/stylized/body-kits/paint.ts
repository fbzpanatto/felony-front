import { Color, type BufferGeometry } from 'three';
import type { KitCar } from '../../../../models/body-kit';
import type { SpecialPaintType } from '../../../../models/vehicle-paints';

export interface Livery {
  base: number;
  frontArch?: number;
  rearArch?: number;
  rear?: number;
  sill?: number;
}

// Area-weighted medians of the GLB paint alpha divided by its linear paint reference.
const weights: Partial<Record<KitCar, number>> = {
  bavarian: 1.24, delta: .96, escort: .8, esprit: .8, kaido: .8,
  kanjo: .8, kansainx: .8, shogun: .9, fuoco: 1.03, ttrs: 1.02,
};

const fixed: Partial<Record<KitCar, number>> = {
  apex: 0xc91923, dmc: 0x8b8b8b, taxi: 0xfece2b, ttrscup: 0xffe516,
};

export const liveries: Record<Extract<KitCar, SpecialPaintType>, Livery> = {
  bavarian: { base: 0xa7abb4, frontArch: 0x143b87, rearArch: 0x143b87, rear: 0x143b87 },
  delta: { base: 0xe6e9ed, frontArch: 0x091e3e, rearArch: 0xe70e0a },
  escort: { base: 0xecedf1 },
  esprit: { base: 0x1e41a3 },
  kaido: { base: 0xc0c3ca },
  kanjo: { base: 0x6ab426 },
  kansainx: { base: 0xe8e8ea, sill: 0xb91d28 },
  shogun: { base: 0xebece6, rearArch: 0x161d37, rear: 0x161d37 },
  tofu86: { base: 0xe9e9e9, sill: 0x2a2a29 },
};

export function solidPaint(type: KitCar, hex: number): Color {
  const paint = new Color(fixed[type] ?? hex);
  paint.multiplyScalar(weights[type] ?? 1);
  return paint.setRGB(Math.min(1,paint.r),Math.min(1,paint.g),Math.min(1,paint.b));
}

export function shadeLivery(geometry: BufferGeometry, livery: Livery): void {
  const tint = new Color(livery.base);
  const colors = geometry.getAttribute('color');
  for (let i = 0; i < colors.count; i++) {
    if (colors.getX(i) === 1 && colors.getY(i) === 1 && colors.getZ(i) === 1) {
      colors.setXYZ(i, tint.r, tint.g, tint.b);
    }
  }
}
