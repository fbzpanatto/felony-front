import { noise } from '../tile-utils';
import { px } from './px';
import { STORE_BAND_M, STORE_BAYS, STORE_PERIOD_M } from './storefront-themes';

export function drawLobbyStrip(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const pxPorM = h / STORE_PERIOD_M;
  const bandH = STORE_BAND_M * pxPorM;
  const y0 = h - bandH;
  ctx.fillStyle = '#22252a';
  ctx.fillRect(0, 0, w, y0);

  const bw = w / STORE_BAYS;
  const plinth = bandH * 0.12;
  const fasciaH = bandH * 0.18;
  const glassY = y0 + fasciaH;
  const glassH = bandH - plinth - fasciaH;

  for (let i = 0; i < STORE_BAYS; i++) {
    const x = i * bw;
    const kind = i % STORE_BAYS;

    ctx.fillStyle = '#1e2126';
    ctx.fillRect(x, y0, bw, bandH);

    ctx.fillStyle = '#141619';
    ctx.fillRect(x, h - plinth, bw, plinth);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(x, h - plinth, bw, 1.5);

    ctx.fillStyle = '#282c32';
    ctx.fillRect(x, y0, bw, fasciaH);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(x, y0, bw, 1.5);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(x, y0 + fasciaH - 1.5, bw, 1.5);

    const glassX = x + bw * 0.05;
    const glassW = bw * 0.90;

    const grad = ctx.createLinearGradient(glassX, glassY, glassX + glassW * 0.6, glassY + glassH);
    grad.addColorStop(0, '#1c2834');
    grad.addColorStop(0.4, '#243444');
    grad.addColorStop(1, '#101a22');
    ctx.fillStyle = grad;
    ctx.fillRect(glassX, glassY, glassW, glassH);

    ctx.fillStyle = 'rgba(230,205,160,0.14)';
    ctx.fillRect(glassX, glassY + glassH * 0.45, glassW, glassH * 0.55);

    ctx.fillStyle = '#181b1f';
    ctx.fillRect(glassX - 2, glassY, 4, glassH);
    ctx.fillRect(glassX + glassW - 2, glassY, 4, glassH);
    ctx.fillRect(glassX + glassW * 0.5 - 1.5, glassY, 3, glassH);

    ctx.fillStyle = '#20242a';
    ctx.fillRect(glassX, glassY + glassH * 0.35, glassW, 2.5);

    ctx.fillStyle = '#181a1d';
    ctx.fillRect(x, y0, bw * 0.05, bandH);
    ctx.fillRect(x + bw * 0.95, y0, bw * 0.05, bandH);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(x + bw * 0.05 - 1, y0, 1, bandH);

    if (kind === 1 || kind === 2) {
      const doorW = bw * 0.44;
      const doorX = x + (bw - doorW) / 2;
      ctx.fillStyle = '#16191d';
      ctx.fillRect(doorX, glassY + glassH * 0.15, doorW, glassH * 0.85);
      ctx.fillStyle = '#2c3e50';
      ctx.fillRect(doorX + 3, glassY + glassH * 0.18, doorW / 2 - 4, glassH * 0.80);
      ctx.fillRect(doorX + doorW / 2 + 1, glassY + glassH * 0.18, doorW / 2 - 4, glassH * 0.80);
      ctx.fillStyle = '#c5cdd6';
      ctx.fillRect(doorX + doorW / 2 - 3, glassY + glassH * 0.45, 1.5, glassH * 0.25);
      ctx.fillRect(doorX + doorW / 2 + 1.5, glassY + glassH * 0.45, 1.5, glassH * 0.25);
    } else {
      ctx.fillStyle = '#1a1f26';
      ctx.fillRect(glassX + glassW * 0.20, glassY + glassH * 0.65, glassW * 0.50, glassH * 0.25);
      ctx.fillStyle = 'rgba(200,180,140,0.22)';
      ctx.fillRect(glassX + glassW * 0.15, glassY + glassH * 0.38, glassW * 0.60, glassH * 0.18);
    }

    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.moveTo(glassX, glassY + glassH);
    ctx.lineTo(glassX + glassW * 0.4, glassY);
    ctx.lineTo(glassX + glassW * 0.6, glassY);
    ctx.lineTo(glassX + glassW * 0.2, glassY + glassH);
    ctx.fill();
  }

  noise(ctx, w, h, 80, 0.04, px(0.06));
}

export function drawLobbyStripGlow(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const pxPorM = h / STORE_PERIOD_M;
  const bandH = STORE_BAND_M * pxPorM;
  const y0 = h - bandH;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);

  const bw = w / STORE_BAYS;
  const plinth = bandH * 0.12;
  const fasciaH = bandH * 0.18;
  const glassY = y0 + fasciaH;
  const glassH = bandH - plinth - fasciaH;

  for (let i = 0; i < STORE_BAYS; i++) {
    const x = i * bw;
    const kind = i % STORE_BAYS;
    const glassX = x + bw * 0.05;
    const glassW = bw * 0.90;

    ctx.fillStyle = '#ffdfa0';
    ctx.globalAlpha = 0.35;
    ctx.fillRect(glassX, glassY, glassW, glassH);
    ctx.globalAlpha = 1;

    ctx.fillStyle = '#fff4d0';
    for (let c = 0; c < 3; c++) {
      const lx = glassX + glassW * (0.2 + c * 0.3);
      ctx.fillRect(lx - 6, glassY + 2, 12, 4);
      ctx.globalAlpha = 0.4;
      ctx.beginPath();
      ctx.moveTo(lx - 6, glassY + 6);
      ctx.lineTo(lx - 22, glassY + glassH * 0.6);
      ctx.lineTo(lx + 22, glassY + glassH * 0.6);
      ctx.lineTo(lx + 6, glassY + 6);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    if (kind === 1 || kind === 2) {
      ctx.fillStyle = '#ffeec8';
      ctx.fillRect(x + bw * 0.30, glassY + glassH * 0.20, bw * 0.40, glassH * 0.75);
    } else {
      ctx.fillStyle = '#ffdba0';
      ctx.fillRect(glassX + glassW * 0.18, glassY + glassH * 0.45, glassW * 0.54, glassH * 0.25);
    }
  }
}

export function drawDockStrip(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const pxPorM = h / STORE_PERIOD_M;
  const bandH = STORE_BAND_M * pxPorM;
  const y0 = h - bandH;
  ctx.fillStyle = '#32302d';
  ctx.fillRect(0, 0, w, y0);

  const bw = w / STORE_BAYS;
  const plinth = bandH * 0.16;
  const headerH = bandH * 0.22;
  const doorY = y0 + headerH;
  const doorH = bandH - plinth - headerH;

  for (let i = 0; i < STORE_BAYS; i++) {
    const x = i * bw;
    const kind = i % STORE_BAYS;

    ctx.fillStyle = '#5c5852';
    ctx.fillRect(x, y0, bw, bandH);

    ctx.fillStyle = '#3c3a37';
    ctx.fillRect(x, h - plinth, bw, plinth);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(x, h - plinth, bw, 1.5);

    ctx.fillStyle = '#1c1c1e';
    ctx.fillRect(x + bw * 0.04, h - plinth * 0.85, bw * 0.08, plinth * 0.75);
    ctx.fillRect(x + bw * 0.88, h - plinth * 0.85, bw * 0.08, plinth * 0.75);
    ctx.fillStyle = '#dca020';
    ctx.fillRect(x + bw * 0.04, h - plinth * 0.85, bw * 0.08, 2);
    ctx.fillRect(x + bw * 0.88, h - plinth * 0.85, bw * 0.08, 2);

    ctx.fillStyle = '#44413d';
    ctx.fillRect(x, y0, bw, headerH);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x, y0 + headerH - 1.5, bw, 1.5);

    const doorX = x + bw * 0.14;
    const doorW = bw * 0.72;

    if (kind === 1) {
      ctx.fillStyle = '#504c46';
      ctx.fillRect(doorX, doorY, doorW, doorH);
      const pDoorW = doorW * 0.42;
      const pDoorX = doorX + (doorW - pDoorW) / 2;
      ctx.fillStyle = '#26292e';
      ctx.fillRect(pDoorX - 1.5, doorY, pDoorW + 3, doorH);
      ctx.fillStyle = '#383d44';
      ctx.fillRect(pDoorX, doorY + 1.5, pDoorW, doorH - 1.5);
      ctx.fillStyle = '#1c242c';
      ctx.fillRect(pDoorX + pDoorW * 0.35, doorY + doorH * 0.20, pDoorW * 0.30, doorH * 0.30);
      ctx.fillStyle = '#246b38';
      ctx.fillRect(pDoorX + pDoorW * 0.25, doorY - headerH * 0.45, pDoorW * 0.50, headerH * 0.30);
      ctx.fillStyle = '#202226';
      ctx.fillRect(doorX + doorW * 0.12, doorY + doorH * 0.35, 12, 18);
      ctx.fillRect(doorX + doorW * 0.15, doorY, 2, doorH * 0.35);
      continue;
    }

    const stripeY = y0 + headerH * 0.45;
    const stripeH = headerH * 0.42;
    ctx.fillStyle = '#dca020';
    ctx.fillRect(doorX, stripeY, doorW, stripeH);
    ctx.fillStyle = '#1e1e20';
    const sStep = 10;
    for (let sx = 0; sx < doorW; sx += sStep * 2) {
      ctx.beginPath();
      ctx.moveTo(doorX + sx, stripeY + stripeH);
      ctx.lineTo(doorX + sx + sStep, stripeY);
      ctx.lineTo(doorX + sx + sStep * 1.6, stripeY);
      ctx.lineTo(doorX + sx + sStep * 0.6, stripeY + stripeH);
      ctx.fill();
    }

    if (kind === 2) {
      const openH = doorH * 0.35;
      ctx.fillStyle = '#141618';
      ctx.fillRect(doorX, doorY + doorH - openH, doorW, openH);
      ctx.fillStyle = '#443828';
      ctx.fillRect(doorX + doorW * 0.15, doorY + doorH - openH * 0.70, doorW * 0.35, openH * 0.65);
      ctx.fillRect(doorX + doorW * 0.55, doorY + doorH - openH * 0.50, doorW * 0.30, openH * 0.45);
      ctx.fillStyle = '#cf981c';
      ctx.fillRect(doorX, doorY + doorH - 2, doorW, 2);

      ctx.fillStyle = '#525760';
      ctx.fillRect(doorX, doorY, doorW, doorH - openH);
      ctx.fillStyle = 'rgba(0,0,0,0.40)';
      for (let ry = doorY + 2; ry < doorY + doorH - openH - 1; ry += 3) {
        ctx.fillRect(doorX, ry, doorW, 1.2);
      }
    } else {
      ctx.fillStyle = kind === 0 ? '#545962' : '#4a5058';
      ctx.fillRect(doorX, doorY, doorW, doorH);
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      for (let ry = doorY + 2; ry < doorY + doorH - 1; ry += 3) {
        ctx.fillRect(doorX, ry, doorW, 1.2);
      }
      ctx.fillStyle = 'rgba(235,235,230,0.80)';
      ctx.fillRect(doorX + doorW * 0.42, doorY + doorH * 0.40, doorW * 0.16, doorH * 0.18);
    }

    ctx.fillStyle = '#22252a';
    ctx.fillRect(doorX - 2, doorY, 3, doorH);
    ctx.fillRect(doorX + doorW - 1, doorY, 3, doorH);
  }

  noise(ctx, w, h, 140, 0.08, px(0.06));
}

export function drawDockStripGlow(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const pxPorM = h / STORE_PERIOD_M;
  const bandH = STORE_BAND_M * pxPorM;
  const y0 = h - bandH;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);

  const bw = w / STORE_BAYS;
  const headerH = bandH * 0.22;
  const doorY = y0 + headerH;
  const doorH = bandH - bandH * 0.16 - headerH;

  for (let i = 0; i < STORE_BAYS; i++) {
    const x = i * bw;
    const kind = i % STORE_BAYS;
    const doorX = x + bw * 0.14;
    const doorW = bw * 0.72;

    if (kind === 1) {
      ctx.fillStyle = '#40d065';
      const pDoorW = doorW * 0.42;
      const pDoorX = doorX + (doorW - pDoorW) / 2;
      ctx.fillRect(pDoorX + pDoorW * 0.25, doorY - headerH * 0.45, pDoorW * 0.50, headerH * 0.30);
      continue;
    }

    const lampX = doorX + doorW / 2;
    ctx.fillStyle = '#fff4cc';
    ctx.fillRect(lampX - 5, y0 + headerH * 0.15, 10, 4);

    ctx.globalAlpha = 0.38;
    ctx.beginPath();
    ctx.moveTo(lampX - 5, y0 + headerH * 0.30);
    ctx.lineTo(doorX - 6, doorY + doorH * 0.75);
    ctx.lineTo(doorX + doorW + 6, doorY + doorH * 0.75);
    ctx.lineTo(lampX + 5, y0 + headerH * 0.30);
    ctx.fill();
    ctx.globalAlpha = 1;

    if (kind === 2) {
      ctx.fillStyle = '#f0c060';
      ctx.globalAlpha = 0.25;
      ctx.fillRect(doorX, doorY + doorH * 0.65, doorW, doorH * 0.35);
      ctx.globalAlpha = 1;
    }
  }
}
