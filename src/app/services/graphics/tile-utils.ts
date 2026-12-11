import { WINDOW_DAY, WINDOW_DAY_ALT, WINDOW_DAY_HI, WINDOW_NIGHT, WINDOW_NIGHT_HI } from '../../models/palette';

export function noise(ctx: CanvasRenderingContext2D, w: number, h: number, count: number, alpha: number, size: number) {
  for (let i = 0; i < count; i++) {
    const x = Math.random() * w, y = Math.random() * h;
    const s = size * (0.4 + Math.random());
    ctx.fillStyle = 'rgba(255,255,255,' + (alpha * Math.random()).toFixed(3) + ')';
    ctx.fillRect(x, y, s, s);
    ctx.fillStyle = 'rgba(0,0,0,' + (alpha * Math.random()).toFixed(3) + ')';
    ctx.fillRect(w - x, h - y, s, s);
  }
}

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
