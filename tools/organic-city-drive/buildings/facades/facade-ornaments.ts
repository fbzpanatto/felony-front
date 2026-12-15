import { shade } from '../tile-utils';
import { px } from './px';
import { bandGeom, unit } from './facade-types';
import type { FacadeSpec } from './facade-types';

export function featurePiers(ctx: CanvasRenderingContext2D, w: number, h: number, spec: FacadeSpec, wall: string): void {
  const g = bandGeom(w, h, spec.band);
  const pw = Math.max(px(0.09), g.cw * 0.16);
  const hair = px(0.03);
  for (let c = 0; c <= spec.band.cols; c++) {
    const x = Math.min(w - pw, Math.max(0, c * g.cw - pw / 2));
    ctx.fillStyle = shade(wall, 1.14);
    ctx.fillRect(x, 0, pw, h);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(x, 0, hair, h);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(x + pw - hair, 0, px(0.045), h);
  }
}

export function featureRibbons(ctx: CanvasRenderingContext2D, w: number, h: number, spec: FacadeSpec, glass: string): void {
  const g = bandGeom(w, h, spec.band);
  for (let f = 0; f < spec.band.floors; f++) {
    const y = f * g.fh + g.padY - px(spec.frame);
    ctx.fillStyle = shade(glass, 0.85);
    ctx.fillRect(0, y, w, g.winH + px(spec.frame) * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(0, y, w, px(0.045));
  }
}

export function featureLedges(ctx: CanvasRenderingContext2D, w: number, h: number, spec: FacadeSpec, detail: string): void {
  const g = bandGeom(w, h, spec.band);
  for (let f = 1; f <= spec.band.floors; f++) {
    const y = Math.min(h - px(0.045), f * g.fh - px(0.03));
    const lip = px(0.06), shade1 = px(0.045);
    ctx.fillStyle = shade(detail, 1.24);
    ctx.fillRect(0, y, w, lip);
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.fillRect(0, y + lip, w, shade1);
    ctx.fillStyle = 'rgba(0,0,0,0.10)';
    ctx.fillRect(0, y + lip + shade1, w, px(0.03));
  }
}

export function featureAzulejo(ctx: CanvasRenderingContext2D, w: number, h: number, spec: FacadeSpec, accent: string, seed: number): void {
  const g = bandGeom(w, h, spec.band);
  const bandH = Math.max(px(0.09), g.fh * 0.12);
  const gap = px(0.06);
  const tone = shade(accent, 0.78);
  for (let f = 1; f < spec.band.floors; f++) {
    const y = Math.min(h - bandH - gap, f * g.fh - bandH - gap);
    ctx.fillStyle = tone;
    ctx.fillRect(0, y, w, bandH);
    /** Azulejo de 20 cm, como a fiada do revestimento. */
    const step = Math.max(px(0.2), w / 32);
    for (let x = 0; x < w; x += step) {
      const k = unit(seed, 1300 + (x | 0)) > 0.5 ? 1.06 : 0.94;
      ctx.fillStyle = shade(tone, k);
      ctx.fillRect(x, y, step - px(0.03), bandH);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(0, y, w, px(0.03));
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(0, y + bandH, w, px(0.045));
  }
}

export function featureCornice(ctx: CanvasRenderingContext2D, w: number, h: number, detail: string, dentils: boolean): void {
  const top = Math.max(px(0.09), h * 0.05);
  ctx.fillStyle = shade(detail, 1.30);
  ctx.fillRect(0, 0, w, top);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(0, 0, w, px(0.045));
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.fillRect(0, top, w, px(0.045));
  if (dentils) {
    /** Dentículo de 20 cm de largura a cada 45 cm. */
    const step = px(0.45), dw = px(0.2), dh = px(0.12);
    ctx.fillStyle = shade(detail, 0.86);
    for (let x = px(0.12); x < w - px(0.12); x += step) ctx.fillRect(x, top + px(0.06), dw, dh);
  }
}

export function featurePatches(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number, wall: string): void {
  for (let i = 0; i < 7; i++) {
    const a = unit(seed, 600 + i * 4);
    const b = unit(seed, 601 + i * 4);
    const k = unit(seed, 602 + i * 4);
    const pw = w * (0.06 + 0.16 * unit(seed, 603 + i * 4));
    const ph = h * (0.02 + 0.06 * b);
    ctx.fillStyle = shade(wall, 0.90 + 0.22 * k);
    ctx.globalAlpha = 0.55;
    ctx.fillRect(a * w * 0.9, b * h * 0.9, pw, ph);
    ctx.globalAlpha = 1;
  }
}

export function featureRust(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number, accent: string): void {
  ctx.globalAlpha = 0.30;
  for (let i = 0; i < 22; i++) {
    const a = unit(seed, 800 + i * 3);
    const b = unit(seed, 801 + i * 3);
    const len = px(0.1) + px(0.6) * unit(seed, 802 + i * 3);
    ctx.fillStyle = i % 3 === 0 ? accent : shade(accent, 0.72);
    ctx.fillRect(a * w, b * h * 0.8, px(0.045), len);
  }
  ctx.globalAlpha = 1;
}

export function featureFireEscape(ctx: CanvasRenderingContext2D, w: number, h: number, spec: FacadeSpec, seed: number, mask: boolean): void {
  const g = bandGeom(w, h, spec.band);
  const steel = mask ? '#000000' : '#2c2f33';
  const steelHi = mask ? '#000000' : 'rgba(220,225,230,0.28)';
  const rail = Math.max(px(0.03), g.fh * 0.055);
  const bars = Math.max(6, Math.round(g.cw * 0.30));
  const hair = px(0.03);
  const bar = px(0.04);
  ctx.globalAlpha = mask ? 0.92 : 1;
  for (let c = 0; c < spec.band.cols; c++) {
    // Uma escada POR COLUNA (nem toda coluna tem): a face mostra as colunas em sequência
    // baía a baía, então a escada aparece em algumas baías em vez de sair cortada ao meio.
    if (unit(seed, 700 + c) < 0.42) continue;
    const x0 = c * g.cw + g.cw * 0.14;
    const x1 = (c + 1) * g.cw - g.cw * 0.14;
    for (let f = 1; f < spec.band.floors; f++) {
      const y = f * g.fh + g.fh * 0.80;
      ctx.fillStyle = mask ? '#000' : 'rgba(0,0,0,0.35)';
      ctx.fillRect(x0 + hair, y + rail, x1 - x0, px(0.06));
      ctx.fillStyle = steel;
      ctx.fillRect(x0, y, x1 - x0, rail);
      ctx.fillStyle = steelHi;
      ctx.fillRect(x0, y, x1 - x0, hair);
      ctx.fillStyle = steel;
      for (let b = 0; b <= bars; b++) {
        ctx.fillRect(x0 + ((x1 - x0) * b) / bars, y - g.fh * 0.34, bar, g.fh * 0.34);
      }
      ctx.fillStyle = mask ? '#000' : steel;
      ctx.fillRect(x0, y - g.fh * 0.36, x1 - x0, rail * 0.8);
      const dir = unit(seed, 900 + f + c * 7) > 0.5 ? 1 : -1;
      const sx = dir > 0 ? x0 + hair : x1 - hair;
      ctx.strokeStyle = steel;
      ctx.lineWidth = Math.max(bar, g.fh * 0.05);
      ctx.beginPath();
      ctx.moveTo(sx, y);
      ctx.lineTo(sx + dir * (x1 - x0) * 0.55, y - g.fh * 0.80);
      ctx.stroke();
      ctx.fillStyle = mask ? '#000' : 'rgba(0,0,0,0.30)';
      ctx.fillRect(x0, y + rail, x1 - x0, px(0.045));
    }
  }
  ctx.globalAlpha = 1;
}
