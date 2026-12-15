import { noise, shade } from '../tile-utils';
import { px } from './px';
import { bandGeom, unit } from './facade-types';
import type { FacadeBand } from './facade-types';

export function surfacePlaster(ctx: CanvasRenderingContext2D, w: number, h: number, wall: string, seed: number): void {
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 10; i++) {
    const a = unit(seed, 30 + i * 3);
    const b = unit(seed, 31 + i * 3);
    ctx.fillStyle = a > 0.5 ? 'rgba(255,255,255,0.050)' : 'rgba(0,0,0,0.060)';
    ctx.fillRect(b * w * 0.9, a * h * 0.9, w * (0.06 + 0.18 * a), h * (0.02 + 0.08 * b));
  }
  for (let i = 0; i < 260; i++) {
    const a = unit(seed, 120 + i * 2);
    const b = unit(seed, 121 + i * 2);
    ctx.fillStyle = a > 0.5 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.065)';
    ctx.fillRect(b * w, a * h, px(0.05), px(0.05));
  }
}

export function surfaceBrick(ctx: CanvasRenderingContext2D, w: number, h: number, wall: string, seed: number): void {
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, w, h);
  /** Fiada de tijolo à vista: 24 cm de altura por 62 cm de comprimento (bloco pintado). */
  const rowH = px(0.24);
  const brickW = px(0.62);
  ctx.fillStyle = shade(wall, 0.72);
  for (let y = 0; y < h; y += rowH) {
    ctx.fillRect(0, y, w, 1);
    const off = ((y / rowH) | 0) % 2 === 0 ? 0 : brickW / 2;
    for (let x = off; x < w; x += brickW) ctx.fillRect(x, y, 1, rowH);
  }
  for (let i = 0; i < 26; i++) {
    const a = unit(seed, 400 + i * 4);
    const b = unit(seed, 401 + i * 4);
    const k = unit(seed, 402 + i * 4);
    ctx.fillStyle = k > 0.5 ? 'rgba(255,235,205,0.055)' : 'rgba(20,10,5,0.075)';
    const bw = brickW * (0.8 + unit(seed, 403 + i * 4));
    ctx.fillRect(((b * w) / brickW | 0) * brickW, ((a * h) / rowH | 0) * rowH, bw, rowH - 1);
  }
}

export function surfaceCorrugated(ctx: CanvasRenderingContext2D, w: number, h: number, wall: string, seed: number): void {
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, w, h);
  const pitch = px(0.30);
  const wave = [px(0.05), px(0.04), px(0.09)];
  for (let x = 0; x < w; x += pitch) {
    ctx.fillStyle = shade(wall, 1.16);
    ctx.fillRect(x, 0, wave[0], h);
    ctx.fillStyle = shade(wall, 0.74);
    ctx.fillRect(x + wave[0], 0, wave[1], h);
    ctx.fillStyle = shade(wall, 0.92);
    ctx.fillRect(x + wave[0] + wave[1], 0, wave[2], h);
  }
  const seams = 2 + (seed % 2);
  for (let s = 1; s <= seams; s++) {
    const y = (h * s) / (seams + 1);
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    ctx.fillRect(0, y, w, px(0.045));
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(0, y + px(0.045), w, px(0.03));
  }
}

export function surfaceCurtain(ctx: CanvasRenderingContext2D, w: number, h: number, wall: string, glass: string, b: FacadeBand): void {
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, w, h);
  const g = bandGeom(w, h, b);
  const grad = ctx.createLinearGradient(0, 0, w * 0.6, h);
  grad.addColorStop(0, 'rgba(190,215,235,0.22)');
  grad.addColorStop(0.45, 'rgba(120,150,175,0.08)');
  grad.addColorStop(1, 'rgba(30,50,70,0.20)');
  for (let f = 0; f < b.floors; f++) {
    const y = f * g.fh + g.padY;
    ctx.fillStyle = glass;
    ctx.fillRect(0, y, w, g.winH);
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, w, g.winH);
    const edge = px(0.045);
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fillRect(0, y + g.winH, w, edge);
    ctx.fillStyle = shade(wall, 1.18);
    ctx.fillRect(0, y + g.winH + edge, w, Math.max(edge, g.fh * 0.10));
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, y + g.winH + edge + Math.max(edge, g.fh * 0.10), w, px(0.03));
  }
}

export function weather(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number): void {
  const soot = ctx.createLinearGradient(0, 0, 0, h * 0.26);
  soot.addColorStop(0, 'rgba(0,0,0,0.17)');
  soot.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = soot;
  ctx.fillRect(0, 0, w, h * 0.26);

  const base = ctx.createLinearGradient(0, h, 0, h * 0.86);
  base.addColorStop(0, 'rgba(0,0,0,0.22)');
  base.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = base;
  ctx.fillRect(0, h * 0.86, w, h * 0.14);

  ctx.globalAlpha = 0.16;
  for (let i = 0; i < 14; i++) {
    const a = unit(seed, 1500 + i * 2);
    const b = unit(seed, 1501 + i * 2);
    ctx.fillStyle = 'rgba(20,18,16,1)';
    ctx.fillRect(a * w, b * h * 0.7, px(0.04), px(0.12) + px(0.36) * a);
  }
  ctx.globalAlpha = 1;
  noise(ctx, w, h, 90, 0.095, px(0.06));
}
