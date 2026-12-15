import { noise } from '../tile-utils';
import { px } from './px';
import { STORE_BAND_M, STORE_BAYS, STORE_PERIOD_M, StoreThemeConfig } from './storefront-themes';

export function drawHarmonizedStoreStrip(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: StoreThemeConfig,
): void {
  const pxPorM = h / STORE_PERIOD_M;
  const bandH = STORE_BAND_M * pxPorM;
  const y0 = h - bandH;

  // Parede de fundo acima da faixa da loja
  ctx.fillStyle = theme.wallBase;
  ctx.fillRect(0, 0, w, y0);

  const bw = w / STORE_BAYS;
  const plinth = bandH * 0.16;
  const signH = bandH * 0.22;
  const glassY = y0 + signH;
  const glassH = bandH - plinth - signH;
  const glassBottom = h - plinth;

  for (let i = 0; i < STORE_BAYS; i++) {
    const x = i * bw;
    const kind = i % STORE_BAYS;

    // 1. Fundo base das paredes e pilastras
    ctx.fillStyle = (kind === 1 || kind === 3) ? theme.wallAlt : theme.wallBase;
    ctx.fillRect(x, y0, bw, bandH);

    // 2. Textura arquitetônica de alvenaria/pedra nas pilastras e paredes
    if (theme.masonryStyle === 'ashlar') {
      const stoneH = bandH / 9;
      for (let sy = y0; sy < glassBottom; sy += stoneH) {
        ctx.fillStyle = theme.jointColor || 'rgba(0,0,0,0.35)';
        ctx.fillRect(x, sy, bw, 1.8);
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(x, sy + 1.8, bw, 1.0);
      }
    } else if (theme.masonryStyle === 'brick') {
      const brickH = bandH / 18;
      for (let r = 0; r < 18; r++) {
        const by = y0 + r * brickH;
        if (by >= glassBottom) break;
        ctx.fillStyle = theme.jointColor || 'rgba(0,0,0,0.35)';
        ctx.fillRect(x, by, bw, 1.2);
        const shift = (r % 2) * 12;
        for (let bx = x + shift; bx < x + bw; bx += 24) {
          ctx.fillRect(bx, by, 1.2, brickH);
        }
      }
    } else if (theme.masonryStyle === 'stone') {
      const stoneH = bandH / 7;
      for (let sy = y0; sy < glassBottom; sy += stoneH) {
        ctx.fillStyle = theme.jointColor || 'rgba(0,0,0,0.30)';
        ctx.fillRect(x, sy, bw, 1.5);
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.fillRect(x, sy + 1.5, bw, 0.8);
      }
    } else {
      const panelH = bandH / 4;
      for (let sy = y0 + panelH; sy < glassBottom; sy += panelH) {
        ctx.fillStyle = theme.jointColor || 'rgba(0,0,0,0.35)';
        ctx.fillRect(x, sy, bw, 1.5);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.30)';
      for (const pxPos of [x + bw * 0.04, x + bw * 0.96]) {
        for (let py = y0 + panelH * 0.5; py < glassBottom; py += panelH) {
          ctx.beginPath();
          ctx.arc(pxPos, py, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 3. Embasamento / rodapé na calçada
    ctx.fillStyle = theme.plinthColor;
    ctx.fillRect(x, glassBottom, bw, plinth);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(x, glassBottom, bw, 1.8);
    ctx.fillStyle = 'rgba(0,0,0,0.40)';
    ctx.fillRect(x, glassBottom + 1.8, bw, 1.2);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(x, glassBottom, 2, plinth);

    // 4. Platibanda / arquitrave do letreiro
    ctx.fillStyle = theme.fasciaColor;
    ctx.fillRect(x, y0, bw, signH);
    ctx.fillStyle = 'rgba(255,255,255,0.20)';
    ctx.fillRect(x, y0, bw, 2);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(x, y0 + 2, bw, 1.5);
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(x, y0 + signH - 2, bw, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(x, y0 + signH, bw, 1);

    // Painel emoldurado do letreiro
    const sbX = x + bw * 0.08;
    const sbW = bw * 0.84;
    const sbY = y0 + signH * 0.14;
    const sbH = signH * 0.72;

    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(sbX - 1, sbY - 1, sbW + 2, sbH + 2);
    ctx.fillStyle = theme.signColors[kind % 3];
    ctx.fillRect(sbX, sbY, sbW, sbH);

    ctx.strokeStyle = theme.signTextColor;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1;
    ctx.strokeRect(sbX + 2, sbY + 2, sbW - 4, sbH - 4);
    ctx.globalAlpha = 1;

    ctx.fillStyle = theme.signTextColor;
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const storeNames = ['BOUTIQUE', 'CAFE & BISTRO', 'LIBRAIRIE', 'ATELIER'];
    ctx.fillText(storeNames[kind], sbX + sbW / 2, sbY + sbH / 2);

    // 5. Vãos da loja (vitrines, porta, toldos, portão)
    if (kind === 3) {
      // Portão de enrolar / entrada de serviço com grelhas elegantes
      const dw = bw * 0.84;
      const dx = x + bw * 0.08;
      ctx.fillStyle = theme.frameColor;
      ctx.fillRect(dx - 2, glassY, dw + 4, glassH);

      ctx.fillStyle = theme.shutterColor;
      ctx.fillRect(dx, glassY, dw, glassH);

      for (let ry = glassY + 3; ry < glassBottom - 2; ry += 3.5) {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(dx, ry, dw, 1.2);
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.fillRect(dx, ry + 1.2, dw, 0.8);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.50)';
      ctx.fillRect(dx, glassBottom - 12, dw, 12);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(dx, glassBottom - 12, dw, 1.5);
    } else if (kind === 1) {
      // Porta de entrada à esquerda + vitrine à direita
      const doorW = bw * 0.38;
      const doorX = x + bw * 0.08;
      const winX = x + bw * 0.50;
      const winW = bw * 0.42;

      // Vitrine à direita
      ctx.fillStyle = theme.frameColor;
      ctx.fillRect(winX - 1.5, glassY, winW + 3, glassH);
      ctx.fillStyle = '#1c2630';
      ctx.fillRect(winX, glassY, winW, glassH);

      const g = ctx.createLinearGradient(winX, glassY, winX + winW * 0.7, glassBottom);
      g.addColorStop(0, 'rgba(210,230,245,0.28)');
      g.addColorStop(0.4, 'rgba(140,165,185,0.12)');
      g.addColorStop(1, 'rgba(20,30,40,0.25)');
      ctx.fillStyle = g;
      ctx.fillRect(winX, glassY, winW, glassH);

      // Iluminação interna e pedestal de exposição
      ctx.fillStyle = 'rgba(255,215,150,0.22)';
      ctx.fillRect(winX + winW * 0.10, glassY + glassH * 0.30, winW * 0.80, glassH * 0.70);
      ctx.fillStyle = 'rgba(240,225,200,0.40)';
      ctx.fillRect(winX + winW * 0.20, glassY + glassH * 0.50, winW * 0.40, glassH * 0.45);

      // Toldo da vitrine
      const awX = winX - 2;
      const awW = winW + 4;
      const awH = glassH * 0.30;
      ctx.fillStyle = theme.awningColors[1];
      ctx.fillRect(awX, glassY, awW, awH);
      ctx.fillStyle = 'rgba(255,255,255,0.24)';
      for (let sx = 0; sx < awW; sx += 8) {
        ctx.fillRect(awX + sx, glassY, 4, awH);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(awX, glassY + awH - 2, awW, 2);
      ctx.fillRect(winX, glassY + awH, winW, glassH * 0.10);

      // Porta de entrada à esquerda
      ctx.fillStyle = theme.frameColor;
      ctx.fillRect(doorX - 2, glassY, doorW + 4, glassH);
      ctx.fillStyle = '#2a221c';
      ctx.fillRect(doorX, glassY, doorW, glassH);

      // Painel de vidro da porta (65% superior)
      const dgW = doorW * 0.70;
      const dgX = doorX + (doorW - dgW) / 2;
      const dgH = glassH * 0.62;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(dgX - 1, glassY + 4, dgW + 2, dgH + 2);
      ctx.fillStyle = '#1e2832';
      ctx.fillRect(dgX, glassY + 5, dgW, dgH);
      ctx.fillStyle = 'rgba(255,225,160,0.30)';
      ctx.fillRect(dgX, glassY + 5, dgW, dgH);

      // Puxador de latão
      ctx.fillStyle = '#d4af37';
      ctx.fillRect(doorX + doorW - 7, glassY + glassH * 0.48, 3, 16);
      ctx.fillStyle = 'rgba(0,0,0,0.40)';
      ctx.fillRect(doorX + doorW - 8, glassY + glassH * 0.48, 1, 16);
    } else {
      // Ampla vitrine panorâmica (kind 0 ou 2)
      const winX = x + bw * 0.08;
      const winW = bw * 0.84;

      ctx.fillStyle = theme.frameColor;
      ctx.fillRect(winX - 1.5, glassY, winW + 3, glassH);
      ctx.fillStyle = '#182028';
      ctx.fillRect(winX, glassY, winW, glassH);

      const g = ctx.createLinearGradient(winX, glassY, winX + winW * 0.7, glassBottom);
      g.addColorStop(0, 'rgba(215,235,250,0.30)');
      g.addColorStop(0.4, 'rgba(145,170,190,0.12)');
      g.addColorStop(1, 'rgba(20,30,40,0.26)');
      ctx.fillStyle = g;
      ctx.fillRect(winX, glassY, winW, glassH);

      // Iluminação interna quente e pedestais decorativos
      ctx.fillStyle = 'rgba(255,215,150,0.22)';
      ctx.fillRect(winX + winW * 0.10, glassY + glassH * 0.32, winW * 0.80, glassH * 0.68);
      ctx.fillStyle = 'rgba(240,225,200,0.35)';
      ctx.fillRect(winX + winW * 0.15, glassY + glassH * 0.52, winW * 0.28, glassH * 0.42);
      ctx.fillRect(winX + winW * 0.55, glassY + glassH * 0.56, winW * 0.26, glassH * 0.38);

      // Montante vertical central
      ctx.fillStyle = 'rgba(0,0,0,0.40)';
      ctx.fillRect(winX + winW * 0.50 - 1, glassY, 2, glassH);
      ctx.fillStyle = theme.frameColor;
      ctx.fillRect(winX + winW * 0.50 - 0.75, glassY, 1.5, glassH);

      // Toldo largo
      const awX = winX - 2;
      const awW = winW + 4;
      const awH = glassH * 0.32;
      ctx.fillStyle = theme.awningColors[kind === 0 ? 0 : 2];
      ctx.fillRect(awX, glassY, awW, awH);
      ctx.fillStyle = 'rgba(255,255,255,0.24)';
      for (let sx = 0; sx < awW; sx += 8) {
        ctx.fillRect(awX + sx, glassY, 4, awH);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.36)';
      ctx.fillRect(awX, glassY + awH - 2, awW, 2);
      ctx.fillRect(winX, glassY + awH, winW, glassH * 0.10);
    }

    // 6. Pilastra clássica decorativa emoldurando a baía
    ctx.fillStyle = theme.pilasterColor;
    ctx.fillRect(x + bw * 0.005, glassY, bw * 0.07, glassH);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(x + bw * 0.005, glassY, bw * 0.07, 2.5);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x + bw * 0.005, glassY + 2.5, bw * 0.07, 1.5);
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.fillRect(x + bw * 0.005, glassBottom - 3, bw * 0.07, 3);
  }

  noise(ctx, w, h, 110, 0.06, px(0.06));
}

export function drawHarmonizedStoreStripGlow(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: StoreThemeConfig,
): void {
  const pxPorM = h / STORE_PERIOD_M;
  const bandH = STORE_BAND_M * pxPorM;
  const y0 = h - bandH;

  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);

  const bw = w / STORE_BAYS;
  const plinth = bandH * 0.16;
  const signH = bandH * 0.22;
  const glassY = y0 + signH;
  const glassH = bandH - plinth - signH;

  for (let i = 0; i < STORE_BAYS; i++) {
    const x = i * bw;
    const kind = i % STORE_BAYS;

    // Iluminação do letreiro por spots
    const sbX = x + bw * 0.08;
    const sbW = bw * 0.84;
    const sbY = y0 + signH * 0.14;
    const sbH = signH * 0.72;

    ctx.fillStyle = '#fff0c8';
    ctx.fillRect(sbX + sbW * 0.25 - 4, y0 + 2, 8, 3);
    ctx.fillRect(sbX + sbW * 0.75 - 4, y0 + 2, 8, 3);

    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#ffe8b4';
    ctx.beginPath();
    ctx.moveTo(sbX + sbW * 0.25 - 4, y0 + 5);
    ctx.lineTo(sbX + sbW * 0.10, sbY + sbH);
    ctx.lineTo(sbX + sbW * 0.45, sbY + sbH);
    ctx.lineTo(sbX + sbW * 0.25 + 4, y0 + 5);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(sbX + sbW * 0.75 - 4, y0 + 5);
    ctx.lineTo(sbX + sbW * 0.55, sbY + sbH);
    ctx.lineTo(sbX + sbW * 0.90, sbY + sbH);
    ctx.lineTo(sbX + sbW * 0.75 + 4, y0 + 5);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Texto do letreiro iluminado
    ctx.fillStyle = '#ffe090';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const storeNames = ['BOUTIQUE', 'CAFE & BISTRO', 'LIBRAIRIE', 'ATELIER'];
    ctx.fillText(storeNames[kind], sbX + sbW / 2, sbY + sbH / 2);

    if (kind === 3) {
      // Luz noturna de segurança sobre o portão
      const lampX = x + bw * 0.50;
      ctx.fillStyle = '#ffe090';
      ctx.fillRect(lampX - 5, glassY + 4, 10, 4);
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.arc(lampX, glassY + 6, 28, 0, Math.PI);
      ctx.fill();
      ctx.globalAlpha = 1;
      continue;
    }

    if (kind === 1) {
      // Brilho da porta de entrada + vitrine
      const doorW = bw * 0.38;
      const doorX = x + bw * 0.08;
      const dgW = doorW * 0.70;
      const dgX = doorX + (doorW - dgW) / 2;
      const dgH = glassH * 0.62;

      ctx.fillStyle = '#ffd080';
      ctx.globalAlpha = 0.40;
      ctx.fillRect(dgX, glassY + 5, dgW, dgH);

      const winX = x + bw * 0.50;
      const winW = bw * 0.42;
      ctx.fillStyle = '#ffcf70';
      ctx.globalAlpha = 0.28;
      ctx.fillRect(winX, glassY + glassH * 0.28, winW, glassH * 0.72);
      ctx.fillStyle = '#ffe8a0';
      ctx.globalAlpha = 0.55;
      ctx.fillRect(winX + winW * 0.20, glassY + glassH * 0.45, winW * 0.40, glassH * 0.45);
      ctx.globalAlpha = 1;
    } else {
      // Brilho da vitrine panorâmica
      const winX = x + bw * 0.08;
      const winW = bw * 0.84;
      ctx.fillStyle = '#ffcf70';
      ctx.globalAlpha = 0.28;
      ctx.fillRect(winX, glassY + glassH * 0.28, winW, glassH * 0.72);
      ctx.fillStyle = '#ffe8a0';
      ctx.globalAlpha = 0.50;
      ctx.fillRect(winX + winW * 0.15, glassY + glassH * 0.48, winW * 0.30, glassH * 0.45);
      ctx.fillRect(winX + winW * 0.55, glassY + glassH * 0.52, winW * 0.28, glassH * 0.42);
      ctx.globalAlpha = 1;
    }
  }
}
