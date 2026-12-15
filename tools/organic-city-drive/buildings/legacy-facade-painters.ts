import { mulberry32 } from '../../../src/app/models/utils';
import { noise, shade, hasWindow, windowColor, windowGlowColor } from './tile-utils';

const FACADE_FLOORS = 4;
const FACADE_COLS = 6;

const FACADE_WIN_W = 0.46;
const FACADE_WIN_H = 0.62;
const FACADE_WIN_PAD_Y = 0.22;

const MEDICAL_FLOORS = 5;
const MEDICAL_PANELS = 8;
const MEDICAL_BAND_TOP = 0.22;
const MEDICAL_BAND_H = 0.48;

export function drawFacade(ctx: CanvasRenderingContext2D, w: number, h: number, pal: readonly string[], seed: number, shop = false) {
  const rng = mulberry32(seed);
  const [wall, detail] = pal;

  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 14; i++) {
    const k = rng() > 0.5 ? 0.06 : -0.06;
    ctx.fillStyle = k > 0 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(rng() * w, rng() * h, 5 + rng() * 18, 4 + rng() * 12);
  }

  const floors = FACADE_FLOORS;
  const cols = FACADE_COLS;
  const fh = h / floors, cw = w / cols;

  const bandH = Math.max(2, Math.round(fh * 0.10));
  for (let f = 1; f < floors; f++) {
    const y = f * fh;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, y - bandH - 1, w, 1);
    ctx.fillStyle = shade(detail, 1.30);
    ctx.fillRect(0, y - bandH, w, bandH);
    ctx.fillStyle = shade(detail, 1.55);
    ctx.fillRect(0, y - 1, w, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, y, w, 1);
  }

  const winW = cw * FACADE_WIN_W, winH = fh * FACADE_WIN_H;
  const padX = (cw - winW) / 2, padY = fh * FACADE_WIN_PAD_Y;

  const frame = Math.max(1, Math.round(w / 110));
  const sill = shade(detail, 0.62);
  const sillTop = shade(detail, 1.25);
  const frameDark = shade(detail, 0.50);
  const lintel = shade(detail, 0.55);

  for (let f = 0; f < floors; f++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cw + padX;
      const y = f * fh + padY;
      const r = rng();

      ctx.fillStyle = frameDark;
      ctx.fillRect(x - frame, y - frame, winW + frame * 2, winH + frame * 2);

      ctx.fillStyle = windowColor(r);
      ctx.fillRect(x, y, winW, winH);

      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillRect(x, y, winW, Math.max(2, winH * 0.22));

      if (r > 0.35) {
        const g = ctx.createLinearGradient(x, y, x + winW, y + winH);
        g.addColorStop(0, 'rgba(255,255,255,0.30)');
        g.addColorStop(0.5, 'rgba(255,255,255,0.05)');
        g.addColorStop(1, 'rgba(255,255,255,0.0)');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, winW, winH);
      }

      if (winW > 5) {
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.fillRect(x + winW * 0.48, y, 1, winH);
      }

      if (winH > 7) {
        ctx.fillStyle = 'rgba(0,0,0,0.24)';
        ctx.fillRect(x, y + winH * 0.30, winW, 1);
      }

      ctx.fillStyle = lintel;
      ctx.fillRect(x - frame - 1, y - frame - 2, winW + frame * 2 + 2, 2);

      ctx.fillStyle = sill;
      ctx.fillRect(x - frame, y + winH + 1, winW + frame * 2, Math.max(1, frame * 0.8));
      ctx.fillStyle = sillTop;
      ctx.fillRect(x - frame, y + winH, winW + frame * 2, 1);
    }
  }

  const baseH = Math.round(fh * 0.32);
  ctx.fillStyle = shade(detail, 0.48);
  ctx.fillRect(0, h - baseH, w, baseH);
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.fillRect(0, h - baseH, w, 2);
  ctx.fillStyle = shade(detail, 0.70);
  ctx.fillRect(0, h - baseH + 2, w, 1);

  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(0, h - baseH + 4, w, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.20)';
  ctx.fillRect(0, h - 2, w, 2);

  if (shop) {
    const shopH = fh * 1.10;
    ctx.fillStyle = '#1e2226';
    ctx.fillRect(0, h - shopH, w, shopH);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, h - shopH, w, 3);
    ctx.fillStyle = '#3a4650';
    ctx.fillRect(w * 0.05, h - shopH * 0.85, w * 0.9, shopH * 0.66);
    const vg = ctx.createLinearGradient(0, h - shopH * 0.85, 0, h - shopH * 0.19);
    vg.addColorStop(0, 'rgba(255,255,255,0.28)');
    vg.addColorStop(0.55, 'rgba(255,255,255,0.05)');
    vg.addColorStop(1, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = vg;
    ctx.fillRect(w * 0.05, h - shopH * 0.85, w * 0.9, shopH * 0.66);
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.fillRect(w * 0.48, h - shopH * 0.85, Math.max(1, w * 0.018), shopH * 0.66);
    ctx.fillStyle = shade(detail, 0.75);
    ctx.fillRect(0, h - shopH * 0.18, w, Math.max(2, shopH * 0.12));
    ctx.fillStyle = shade(detail, 1.20);
    ctx.fillRect(0, h - shopH * 0.18, w, 1);
  }

  noise(ctx, w, h, 120, 0.10, 3);
}

export function drawFacadeGlow(ctx: CanvasRenderingContext2D, w: number, h: number, pal: readonly string[], seed: number) {
  const rng = mulberry32(seed);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);

  const floors = FACADE_FLOORS;
  const cols = FACADE_COLS;
  const fh = h / floors, cw = w / cols;
  const winW = cw * FACADE_WIN_W, winH = fh * FACADE_WIN_H;
  const padX = (cw - winW) / 2, padY = fh * FACADE_WIN_PAD_Y;
  const frame = Math.max(1, Math.round(w / 110));

  for (let f = 0; f < floors; f++) {
    for (let c = 0; c < cols; c++) {
      const r = rng();
      if (!hasWindow(r, c, f)) continue;
      const col = windowGlowColor(r);
      if (!col) continue;

      const x = c * cw + padX;
      const y = f * fh + padY;

      ctx.fillStyle = col;
      ctx.globalAlpha = 0.22;
      ctx.fillRect(x - frame, y - frame, winW + frame * 2, winH + frame * 2);
      ctx.globalAlpha = 1.0;

      ctx.fillStyle = col;
      ctx.fillRect(x, y, winW, winH);

      if (winW > 5) {
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(x + winW * 0.48, y, 1, winH);
      }
      if (winH > 7) {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(x, y + winH * 0.30, winW, 1);
      }
    }
  }
}

export function drawFacadeRoughness(ctx: CanvasRenderingContext2D, w: number, h: number, _seed: number, shop: boolean) {
  ctx.fillStyle = '#cccccc';
  ctx.fillRect(0, 0, w, h);

  const floors = FACADE_FLOORS;
  const cols = FACADE_COLS;
  const fh = h / floors, cw = w / cols;
  const winW = cw * FACADE_WIN_W, winH = fh * FACADE_WIN_H;
  const padX = (cw - winW) / 2, padY = fh * FACADE_WIN_PAD_Y;
  const frame = Math.max(1, Math.round(w / 110));

  for (let f = 0; f < floors; f++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cw + padX;
      const y = f * fh + padY;

      ctx.fillStyle = '#a8a8a8';
      ctx.fillRect(x - frame, y - frame, winW + frame * 2, winH + frame * 2);

      ctx.fillStyle = '#0a0a0a';
      ctx.fillRect(x, y, winW, winH);

      if (winW > 5) {
        ctx.fillStyle = '#404040';
        ctx.fillRect(x + winW * 0.48, y, 1, winH);
      }
      if (winH > 7) {
        ctx.fillStyle = '#404040';
        ctx.fillRect(x, y + winH * 0.30, winW, 1);
      }
    }
  }

  const bandH = Math.max(2, Math.round(fh * 0.10));
  for (let f = 1; f < floors; f++) {
    ctx.fillStyle = '#c8c8c8';
    ctx.fillRect(0, f * fh - bandH, w, bandH);
  }

  if (shop) {
    const shopH = fh * 1.10;
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(w * 0.05, h - shopH * 0.85, w * 0.9, shopH * 0.66);
  }
  noise(ctx, w, h, 90, 0.10, 3);
}

/**
 * FACHADA RESIDENCIAL DENSA (tiles 32-35). 6 andares × 8 colunas, janela pequena com
 * peitoril fino, parede larga entre janelas. Vocabulário de PRÉDIO DE APARTAMENTOS
 * pequeno e de SOBRADO — o "filler" que hoje usa a mesma grade 4×6 dos escritórios.
 *
 * A leitura muda porque o olho vê mais andares por metro de parede. Onde o prédio
 * comercial mostra 4 janelas grandes, este mostra 6 pequenas — é o que faz o bloco
 * residencial parecer MAIS DENSO sem custar um triângulo a mais.
 */
export function drawFacadeDense(ctx: CanvasRenderingContext2D, w: number, h: number, pal: readonly string[], seed: number) {
  const rng = mulberry32(seed);
  const [wall, detail] = pal;
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.055)';
    ctx.fillRect(rng() * w, rng() * h, 6 + rng() * 16, 4 + rng() * 10);
  }

  const floors = 6, cols = 8;
  const fh = h / floors, cw = w / cols;
  const winW = cw * 0.58, winH = fh * 0.48;
  const padX = (cw - winW) / 2, padY = fh * 0.28;
  const frame = Math.max(1, Math.round(w / 90));
  const frameDark = shade(detail, 0.50);
  const sill = shade(detail, 0.70);
  const sillTop = shade(detail, 1.20);

  for (let f = 0; f < floors; f++) {
    ctx.fillStyle = 'rgba(0,0,0,0.20)';
    ctx.fillRect(0, f * fh, w, 1.2);

    for (let c = 0; c < cols; c++) {
      const x = c * cw + padX;
      const y = f * fh + padY;
      const r = rng();
      ctx.fillStyle = frameDark;
      ctx.fillRect(x - frame, y - frame, winW + frame * 2, winH + frame * 2);
      ctx.fillStyle = windowColor(r);
      ctx.fillRect(x, y, winW, winH);
      ctx.fillStyle = 'rgba(0,0,0,0.30)';
      ctx.fillRect(x, y, winW, Math.max(1, winH * 0.28));
      if (r > 0.55) {
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(x, y + winH * 0.45, winW * 0.45, winH * 0.45);
      }
      ctx.fillStyle = sill;
      ctx.fillRect(x - frame, y + winH, winW + frame * 2, Math.max(1, frame * 0.9));
      ctx.fillStyle = sillTop;
      ctx.fillRect(x - frame, y + winH - 1, winW + frame * 2, 1);
    }
  }

  ctx.fillStyle = shade(detail, 0.62);
  ctx.fillRect(0, h - fh * 0.18, w, fh * 0.18);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0, h - fh * 0.18, w, 1.5);

  noise(ctx, w, h, 90, 0.09, 3);
}

/**
 * GLOW da fachada densa: a MAIORIA das janelas acende à noite — prédio residencial
 * fica cheio à noite, é o OPOSTO do prédio comercial (que fica apagado depois do
 * expediente). Cor levemente quente-âmbar, nunca azulada.
 */
export function drawFacadeDenseGlow(ctx: CanvasRenderingContext2D, w: number, h: number, pal: readonly string[], seed: number) {
  const rng = mulberry32(seed);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);

  const floors = 6, cols = 8;
  const fh = h / floors, cw = w / cols;
  const winW = cw * 0.58, winH = fh * 0.48;
  const padX = (cw - winW) / 2, padY = fh * 0.28;

  for (let f = 0; f < floors; f++) {
    for (let c = 0; c < cols; c++) {
      const r = rng();
      if (r < 0.10) continue;
      if (r < 0.40) continue;
      const col = windowGlowColor(r) ?? '#c88a3a';
      const x = c * cw + padX;
      const y = f * fh + padY;
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.20;
      ctx.fillRect(x - 1, y - 1, winW + 2, winH + 2);
      ctx.globalAlpha = 1.0;
      ctx.fillRect(x, y, winW, winH);
    }
  }
}

export function drawFacadeDenseRoughness(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  ctx.fillStyle = '#c8c8c8';
  ctx.fillRect(0, 0, w, h);

  const floors = 6, cols = 8;
  const fh = h / floors, cw = w / cols;
  const winW = cw * 0.58, winH = fh * 0.48;
  const padX = (cw - winW) / 2, padY = fh * 0.28;

  ctx.fillStyle = '#0a0a0a';
  for (let f = 0; f < floors; f++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillRect(c * cw + padX, f * fh + padY, winW, winH);
    }
  }
  noise(ctx, w, h, 70, 0.10, 3);
}

export function drawFacadeMedical(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = '#b8b4a8';
  ctx.fillRect(0, 0, w, h);

  const floors = MEDICAL_FLOORS;
  const fh = h / floors;
  const panels = MEDICAL_PANELS;
  const bandTop = fh * MEDICAL_BAND_TOP;
  const bandH = fh * MEDICAL_BAND_H;
  const cw = w / panels;

  for (let f = 0; f < floors; f++) {
    const y = f * fh;
    ctx.fillStyle = 'rgba(0,0,0,0.10)';
    ctx.fillRect(0, y, w, 2);

    ctx.fillStyle = '#26343c';
    ctx.fillRect(0, y + bandTop, w, bandH);

    ctx.fillStyle = 'rgba(210,235,248,0.22)';
    ctx.fillRect(0, y + bandTop, w, bandH * 0.35);

    ctx.fillStyle = '#182026';
    ctx.fillRect(0, y + bandTop + bandH * 0.65, w, 1);

    for (let p = 0; p < panels; p++) {
      const px0 = p * cw;
      ctx.fillStyle = '#141a20';
      ctx.fillRect(px0 - 1, y + bandTop, 2, bandH);
      ctx.fillStyle = '#1a2228';
      ctx.fillRect(px0 + cw * 0.5 - 0.5, y + bandTop, 1, bandH);
    }

    ctx.fillStyle = '#1a2024';
    ctx.fillRect(0, y + bandTop - 1, w, 1.5);
    ctx.fillRect(0, y + bandTop + bandH - 0.5, w, 1.5);
  }

  ctx.fillStyle = '#7a2620';
  ctx.fillRect(0, h - fh * 0.12, w, fh * 0.08);

  noise(ctx, w, h, 50, 0.04, 2);
}


export function drawFacadeMedicalGlow(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const rng = mulberry32(seed);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);

  const floors = MEDICAL_FLOORS;
  const fh = h / floors;
  const panels = MEDICAL_PANELS;
  const bandTop = fh * MEDICAL_BAND_TOP;
  const bandH = fh * MEDICAL_BAND_H;
  const cw = w / panels;

  for (let f = 0; f < floors; f++) {
    const y = f * fh;
    for (let p = 0; p < panels; p++) {
      const px0 = p * cw;
      if (rng() > 0.25) {
        const roll = rng();
        const col = roll < 0.45 ? '#e2f0fa'
          : roll < 0.72 ? '#cde7f4'
          : roll < 0.88 ? '#fff3dc'
          : '#b8e4e8';

        const winLeft = px0 + 1.5;
        const winWidth = cw - 3;
        const winTop = y + bandTop + 1.5;
        const winHeight = bandH - 3;

        ctx.fillStyle = col;
        ctx.fillRect(winLeft, winTop, winWidth, winHeight);

        ctx.fillStyle = '#000000';
        ctx.fillRect(px0 + cw * 0.5 - 0.5, winTop, 1, winHeight);

        if (rng() < 0.35) {
          const blindH = winHeight * (0.3 + rng() * 0.35);
          ctx.fillStyle = 'rgba(0,0,0,0.55)';
          ctx.fillRect(winLeft, winTop, winWidth, blindH);
        }
      }
    }
  }
}

export function drawFacadeMedicalRoughness(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = '#d0d0d0';
  ctx.fillRect(0, 0, w, h);

  const floors = MEDICAL_FLOORS;
  const fh = h / floors;
  const bandTop = fh * MEDICAL_BAND_TOP;
  const bandH = fh * MEDICAL_BAND_H;

  ctx.fillStyle = '#0a0a0a';
  for (let f = 0; f < floors; f++) {
    ctx.fillRect(0, f * fh + bandTop, w, bandH);
  }
  noise(ctx, w, h, 50, 0.04, 2);
}
