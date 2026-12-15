import { WINDOW_DAY, WINDOW_DAY_ALT, WINDOW_DAY_HI, WINDOW_NIGHT, WINDOW_NIGHT_HI } from './palette';
export { noise } from '../../../src/app/services/graphics/tile-utils';

export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * k)));
  const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * k)));
  const b = Math.max(0, Math.min(255, Math.round((n & 255) * k)));
  return `rgb(${r},${g},${b})`;
}

export function hasWindow(r: number, c: number, _f: number): boolean {
  const colHash = (((c * 2654435761) >>> 0) % 1000) / 1000;
  if (colHash < 0.12) return false;
  return r > 0.12;
}

export function windowColor(r: number): string {
  if (r > 0.8) return WINDOW_DAY_HI;
  if (r > 0.58) return WINDOW_DAY_ALT;
  return WINDOW_DAY;
}

export function windowGlowColor(r: number): string | null {
  if (r > 0.85) return WINDOW_NIGHT_HI;
  if (r > 0.65) return WINDOW_NIGHT;
  return null;
}
