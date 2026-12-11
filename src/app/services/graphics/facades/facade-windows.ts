import { shade, windowColor, windowGlowColor } from '../tiles';
import { FACADE_FAMILIES, WINDOW_NIGHT, WINDOW_NIGHT_HI } from '../../../models/palette';
import { px } from './px';
import { eachWindow, unit } from './facade-types';
import type { FacadeSpec } from './facade-types';

export function paintWindowsDay(ctx: CanvasRenderingContext2D, w: number, h: number, spec: FacadeSpec, seed: number): void {
  const f = FACADE_FAMILIES[spec.family];
  const fr = px(spec.frame);
  const hair = px(0.03);
  const frameColor = shade(f.detail, 0.52);
  const sill = shade(f.detail, 0.74);
  const sillTop = shade(f.detail, 1.24);
  const lintel = shade(f.detail, 0.64);
  const openShutters = f.accent;
  eachWindow(w, h, spec.band, seed, (x, y, ww, wh, r, idx) => {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(x - fr - hair, y - fr - hair, ww + fr * 2 + hair * 2, wh + fr * 2 + hair * 2);
    ctx.fillStyle = frameColor;
    ctx.fillRect(x - fr, y - fr, ww + fr * 2, wh + fr * 2);

    const closed = spec.windows.includes('shutters') && unit(seed, 300 + idx) > 0.78;
    if (closed) {
      ctx.fillStyle = shade(openShutters, 0.82);
      ctx.fillRect(x, y, ww, wh);
      ctx.fillStyle = 'rgba(0,0,0,0.30)';
      for (let sy = hair; sy < wh; sy += px(0.08)) ctx.fillRect(x, y + sy, ww, px(0.025));
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(x + ww * 0.48, y, hair, wh);
    } else {
      const glass = spec.surface === 'curtain' ? shade(f.glass, 0.90 + r * 0.35) : windowColor(r);
      ctx.fillStyle = glass;
      ctx.fillRect(x, y, ww, wh);
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillRect(x, y, ww, Math.max(hair, wh * 0.22));
      if (r > 0.32) {
        const g = ctx.createLinearGradient(x, y, x + ww, y + wh);
        g.addColorStop(0, 'rgba(255,255,255,0.30)');
        g.addColorStop(0.5, 'rgba(255,255,255,0.05)');
        g.addColorStop(1, 'rgba(255,255,255,0.0)');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, ww, wh);
      }
      if (spec.mullions !== 'none' && ww > px(0.15)) {
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.fillRect(x + ww * 0.48, y, hair, wh);
      }
      if (spec.mullions === 'both' && wh > px(0.2)) {
        ctx.fillStyle = 'rgba(0,0,0,0.26)';
        ctx.fillRect(x, y + wh * 0.30, ww, hair);
      }
    }

    ctx.fillStyle = lintel;
    ctx.fillRect(x - fr - hair, y - fr - px(0.06), ww + fr * 2 + hair * 2, px(0.06));
    ctx.fillStyle = sill;
    ctx.fillRect(x - fr, y + wh + hair, ww + fr * 2, Math.max(hair, fr * 0.9));
    ctx.fillStyle = sillTop;
    ctx.fillRect(x - fr, y + wh, ww + fr * 2, hair);

    if (spec.windows.includes('shutters') && !closed) {
      const sw = Math.max(px(0.06), ww * 0.22);
      for (const s of [-1, 1]) {
        const sx = s < 0 ? x - fr - sw : x + ww + fr;
        ctx.fillStyle = openShutters;
        ctx.fillRect(sx, y - fr, sw, wh + fr * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.26)';
        for (let sy = hair; sy < wh; sy += px(0.08)) ctx.fillRect(sx, y - fr + sy, sw, px(0.022));
        ctx.fillStyle = 'rgba(0,0,0,0.30)';
        ctx.fillRect(s < 0 ? sx + sw - hair : sx, y - fr, hair, wh + fr * 2);
      }
    }

    if (spec.windows.includes('awnings') && unit(seed, 700 + idx) > 0.45) {
      const aw = ww + fr * 3;
      const ax = x - fr * 1.5;
      const ah = Math.max(px(0.08), wh * 0.26);
      const ay = y - fr - px(0.06);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(ax + hair, ay + ah, aw, px(0.045));
      ctx.fillStyle = f.accent;
      ctx.fillRect(ax, ay, aw, ah);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      for (let sx = 0; sx < aw; sx += px(0.13)) ctx.fillRect(ax + sx, ay, px(0.06), ah);
      ctx.fillStyle = 'rgba(0,0,0,0.30)';
      ctx.fillRect(ax, ay + ah - hair, aw, hair);
    }

    if (spec.windows.includes('acUnits') && unit(seed, 500 + idx) > 0.58) {
      const uw = Math.max(px(0.09), ww * 0.52);
      const uh = Math.max(px(0.08), wh * 0.24);
      const ux = x + ww * 0.24;
      const uy = y + wh + fr + hair;
      ctx.fillStyle = 'rgba(0,0,0,0.30)';
      ctx.fillRect(ux + hair, uy + hair, uw, uh);
      ctx.fillStyle = '#9a9a94';
      ctx.fillRect(ux, uy, uw, uh);
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.fillRect(ux + uw * 0.15, uy + uh * 0.35, uw * 0.7, uh * 0.35);
      ctx.fillStyle = 'rgba(255,255,255,0.20)';
      ctx.fillRect(ux, uy, uw, hair);
    }
  });
}

export function paintWindowsGlow(ctx: CanvasRenderingContext2D, w: number, h: number, spec: FacadeSpec, seed: number): void {
  eachWindow(w, h, spec.band, seed, (x, y, ww, wh, r, idx) => {
    if (unit(seed, 2000 + idx) > spec.litProb) return;
    const shut = spec.windows.includes('shutters') && unit(seed, 300 + idx) > 0.78;
    const col = shut
      ? shade(FACADE_FAMILIES[spec.family].accent, 0.72)
      : (windowGlowColor(r) ?? WINDOW_NIGHT);
    const bright = r > 0.85 ? WINDOW_NIGHT_HI : col;
    ctx.fillStyle = bright;
    ctx.globalAlpha = 0.22;
    ctx.fillRect(x - 1, y - 1, ww + 2, wh + 2);
    ctx.globalAlpha = 1;
    ctx.fillRect(x, y, ww, wh);
    if (shut) {
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      for (let sy = px(0.03); sy < wh; sy += px(0.08)) ctx.fillRect(x, y + sy, ww, px(0.025));
    }
    if (ww > 5) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(x + ww * 0.48, y, px(0.03), wh);
    }
    if (wh > 7) {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(x, y + wh * 0.30, ww, px(0.03));
    }
  });
}

export function paintWindowsRough(ctx: CanvasRenderingContext2D, w: number, h: number, spec: FacadeSpec, seed: number): void {
  eachWindow(w, h, spec.band, seed, (x, y, ww, wh) => {
    const fr = px(spec.frame);
    ctx.fillStyle = `rgb(${spec.roughBase},${spec.roughBase},${spec.roughBase})`;
    ctx.fillRect(x - fr, y - fr, ww + fr * 2, wh + fr * 2);
    const v = spec.roughGlass;
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, ww, wh);
  });
}
