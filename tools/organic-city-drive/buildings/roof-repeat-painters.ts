import { mulberry32 } from '../../../src/app/models/utils';
import { noise } from './tile-utils';

/**
 * TELHA CERÂMICA que REPETE (`RepeatWrapping`) — diferente de `drawRoofTile`, que é uma
 * célula única do atlas. Aqui a fiada tem período inteiro no canvas (8x8 telhas), então a
 * emenda do material cai dentro de uma fiada e não aparece. Uma repetição = `ROOF_TEX_M`
 * metros de telhado (ver `base-resources`).
 */
export function drawRoofClayRepeat(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const rng = mulberry32(seed);
  const rows = 8;
  const cols = 8;
  const rowH = h / rows;
  const colW = w / cols;
  ctx.fillStyle = '#30150f';
  ctx.fillRect(0, 0, w, h);
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const off = (r % 2) * colW * 0.5;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + off;
      const k = 0.90 + rng() * 0.18;
      const red = Math.min(255, 150 * k) | 0;
      const grn = Math.min(255, 60 * k) | 0;
      const blu = Math.min(255, 40 * k) | 0;
      const canal = ctx.createLinearGradient(x, 0, x + colW, 0);
      canal.addColorStop(0, `rgb(${(red * 0.55) | 0}, ${(grn * 0.55) | 0}, ${(blu * 0.55) | 0})`);
      canal.addColorStop(0.42, `rgb(${red}, ${grn}, ${blu})`);
      canal.addColorStop(0.78, `rgb(${Math.min(255, red * 1.16) | 0}, ${Math.min(255, grn * 1.16) | 0}, ${Math.min(255, blu * 1.16) | 0})`);
      canal.addColorStop(1, `rgb(${(red * 0.48) | 0}, ${(grn * 0.48) | 0}, ${(blu * 0.48) | 0})`);
      ctx.fillStyle = canal;
      ctx.fillRect(x, y, colW, rowH);
      const lap = ctx.createLinearGradient(0, y + rowH * 0.7, 0, y + rowH);
      lap.addColorStop(0, 'rgba(0,0,0,0)');
      lap.addColorStop(1, 'rgba(0,0,0,0.5)');
      ctx.fillStyle = lap;
      ctx.fillRect(x, y + rowH * 0.7, colW, rowH * 0.3);
      ctx.fillStyle = 'rgba(255,214,180,0.16)';
      ctx.fillRect(x, y, colW, rowH * 0.08);
    }
  }
  noise(ctx, w, h, 160, 0.05, 2);
}

/**
 * ARDÓSIA/CIMENTO cinza-escuro para telhado que repete: mesmo contrato de período inteiro
 * (6x6 placas desencontradas), placas finas com a espessura clara embaixo.
 */
export function drawRoofSlateRepeat(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const rng = mulberry32(seed);
  // Placa larga e baixa (40 x 24 cm): a fiada tem de mandar na leitura, senão vira piso.
  const rows = 10;
  const cols = 6;
  const rowH = h / rows;
  const colW = w / cols;
  ctx.fillStyle = '#1e2227';
  ctx.fillRect(0, 0, w, h);
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const off = (r % 2) * colW * 0.5;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + off;
      const k = 0.965 + rng() * 0.07;
      ctx.fillStyle = `rgb(${Math.min(255, 76 * k) | 0}, ${Math.min(255, 82 * k) | 0}, ${Math.min(255, 92 * k) | 0})`;
      ctx.fillRect(x + 0.5, y + 0.5, colW - 1, rowH - 1);
      // espessura clara da placa, logo abaixo da sombra da fiada de cima
      ctx.fillStyle = 'rgba(198,214,232,0.05)';
      ctx.fillRect(x + 1, y + rowH - 3.5, colW - 2, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.30)';
      ctx.fillRect(x, y + rowH - 2.5, colW, 2.5);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(x, y + 1, 1.5, rowH - 3.5);
    }
  }
  noise(ctx, w, h, 260, 0.06, 2);
}

/**
 * LAJE IMPERMEABILIZADA do telhado plano (geminado): concreto com manchas e juntas de
 * dilatação, também periódico. Cada mancha é desenhada nas 9 posições da emenda para não
 * aparecer corte quando o material repete.
 */
export function drawRoofDeckRepeat(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const rng = mulberry32(seed);
  ctx.fillStyle = '#4c4f54';
  ctx.fillRect(0, 0, w, h);
  // manchas de concreto curado: úmidas (escuras), eflorescência (claras)
  for (let i = 0; i < 9; i++) {
    const dark = rng() > 0.45;
    blob(ctx, w, h, rng() * w, rng() * h, 26 + rng() * 70,
      dark ? 'rgba(0,0,0,0.13)' : 'rgba(255,255,255,0.10)');
  }
  // juntas de dilatação: sombra funda + fio de luz na borda do pano
  const step = w / 2;
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  for (let x = 0; x <= w; x += step) ctx.fillRect(x, 0, 5, h);
  for (let y = 0; y <= h; y += step) ctx.fillRect(0, y, w, 5);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  for (let x = 5; x <= w; x += step) ctx.fillRect(x + 5, 0, 2, h);
  for (let y = 5; y <= h; y += step) ctx.fillRect(0, y + 5, w, 2);
  // trincas finas
  for (let i = 0; i < 3; i++) {
    const x0 = rng() * w;
    const y0 = rng() * h;
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    let x = x0, y = y0;
    for (let s = 0; s < 5; s++) {
      x += (rng() - 0.5) * 26;
      y += (rng() - 0.5) * 26;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  noise(ctx, w, h, 900, 0.06, 2);
}

/**
 * Desenha uma mancha radial nas 9 posições da emenda para que a textura repita sem
 * corte visível. Usado pelas coberturas de laje.
 */
function blob(ctx: CanvasRenderingContext2D, w: number, h: number, cx: number, cy: number, r: number, inner: string) {
  for (const dx of [-w, 0, w]) {
    for (const dy of [-h, 0, h]) {
      const g = ctx.createRadialGradient(cx + dx, cy + dy, 0, cx + dx, cy + dy, r);
      g.addColorStop(0, inner);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx + dx - r, cy + dy - r, 2 * r, 2 * r);
    }
  }
}

/**
 * COBERTURA IMPERMEABILIZADA do topo de prédio (manta asfáltica): rolos de 1 m com emenda
 * sobreposta, granilha e remendos. Periódica — cada repetição cobre `TOP_TEX_M` metros de
 * laje.
 *
 * A leitura tem que sobreviver ao mipmap: na câmera isométrica a laje aparece com poucos
 * pixels, então o que "conta" são as faixas de 1 m e o contraste da emenda, não o grão fino
 * (que só existe para preencher o detalhe de perto).
 */
export function drawRoofTopRepeat(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const rng = mulberry32(seed);
  ctx.fillStyle = '#2e3135';
  ctx.fillRect(0, 0, w, h);

  // rolos de manta: fiadas de 1 m com emenda sobreposta e leve variação de tom por rolo
  const bands = 4;
  const bandH = h / bands;
  for (let i = 0; i < bands; i++) {
    const y = i * bandH;
    const k = 0.90 + rng() * 0.20;
    const g = ctx.createLinearGradient(0, y, 0, y + bandH);
    g.addColorStop(0, `rgb(${(50 * k) | 0}, ${(53 * k) | 0}, ${(58 * k) | 0})`);
    g.addColorStop(1, `rgb(${(40 * k) | 0}, ${(43 * k) | 0}, ${(47 * k) | 0})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, y, w, bandH);
    // emenda: sombra funda + fio claro do filme que ficou exposto
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, y, w, 3);
    ctx.fillStyle = 'rgba(185,195,210,0.16)';
    ctx.fillRect(0, y + 3, w, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(0, y + bandH - 6, w, 6);
    // transpasse vertical do rolo (o rolo não é contínuo na largura)
    const seam = ((i * 0.37 + 0.18) % 1) * w;
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    ctx.fillRect(seam, y, 2, bandH);
    ctx.fillStyle = 'rgba(190,198,212,0.10)';
    ctx.fillRect(seam + 2, y, 1, bandH);
  }

  // granilha de superfície: o que dá o "fosco sujo" típico da manta
  for (let i = 0; i < 2400; i++) {
    const v = rng();
    ctx.fillStyle = v > 0.5
      ? `rgba(196,203,214,${(0.05 + rng() * 0.10).toFixed(3)})`
      : `rgba(0,0,0,${(0.06 + rng() * 0.12).toFixed(3)})`;
    ctx.fillRect(rng() * w, rng() * h, 1.4, 1.4);
  }

  // remendo de manta: uma peça colada por repetição, de baixo contraste, com o lábio da
  // emenda marcado — lê como reparo de cobertura e não como objeto solto no piso.
  const px = w * (0.12 + rng() * 0.5);
  const py = h * (0.10 + rng() * 0.5);
  const pw = w * 0.22;
  const ph = h * 0.16;
  ctx.fillStyle = 'rgba(150,158,170,0.10)';
  ctx.fillRect(px, py, pw, ph);
  ctx.fillStyle = 'rgba(0,0,0,0.20)';
  ctx.fillRect(px, py, pw, 2);
  ctx.fillRect(px, py, 2, ph);

  // bolhas de ar sob a manta
  for (let i = 0; i < 3; i++) {
    blob(ctx, w, h, rng() * w, rng() * h, 20 + rng() * 26, 'rgba(0,0,0,0.14)');
  }
  noise(ctx, w, h, 1500, 0.05, 2);
}

/**
 * COBERTURA DE BRITA (seixo rolado sobre manta): pedra densa em cinza claro, com pedras
 * maiores, sombra do próprio grão e manchas de desgaste. Periódica, repetida por
 * `TOP_TEX_M`.
 */
export function drawRoofGravelTopRepeat(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const rng = mulberry32(seed);
  ctx.fillStyle = '#4e4f51';
  ctx.fillRect(0, 0, w, h);

  // manchas de tom: nada maior que ~1/4 da repetição. Mancha do tamanho da própria
  // repetição vira xadrez quando a textura tileia (cada laje ganha um brilho médio
  // diferente), então a variação grande tem que ficar por conta da luz, não do mapa.
  for (let i = 0; i < 20; i++) {
    const dark = rng() > 0.45;
    blob(ctx, w, h, rng() * w, rng() * h, 22 + rng() * 46,
      dark ? 'rgba(24,26,30,0.15)' : 'rgba(226,232,240,0.13)');
  }
  for (let i = 0; i < 26; i++) {
    const dark = rng() > 0.5;
    blob(ctx, w, h, rng() * w, rng() * h, 8 + rng() * 16,
      dark ? 'rgba(24,26,30,0.10)' : 'rgba(226,232,240,0.09)');
  }
  // marcas de ancinho: faixas claras no sentido em que a brita foi espalhada
  for (let i = 0; i < 4; i++) {
    const y = rng() * h;
    const t = 5 + rng() * 14;
    const g = ctx.createLinearGradient(0, y - t, 0, y + t);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, rng() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.08)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y - t, w, 2 * t);
  }

  // grão: pedra densa cobrindo o fundo, com fio de luz no topo de cada uma. Brita não é
  // cinza uniforme — mistura basalto escuro, pedra clara e seixo quente, e é essa mistura
  // de famílias de cor que impede o topo de virar um campo azulado chapado.
  const stones = Math.round(w * h * 0.035);
  for (let i = 0; i < stones; i++) {
    const v = rng();
    const x = rng() * w;
    const y = rng() * h;
    const s = v > 0.965 ? 4.5 + rng() * 2 : (v > 0.8 ? 3 + rng() * 1.5 : 1.8 + rng() * 1.4);
    const t = v > 0.86 ? 0.44 + rng() * 0.26 : 0.84 + rng() * 0.50;
    const fam = rng();
    const [br, bg, bb] = fam < 0.18 ? [104, 106, 112] : (fam < 0.42 ? [146, 137, 118] : [118, 120, 124]);
    ctx.fillStyle = `rgb(${Math.min(255, (br * t) | 0)},${Math.min(255, (bg * t) | 0)},${Math.min(255, (bb * t) | 0)})`;
    ctx.fillRect(x, y, s, s);
    if (v < 0.55) {
      ctx.fillStyle = 'rgba(255,255,255,0.20)';
      ctx.fillRect(x, y, s, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(x, y + s - 1, s, 1);
    }
  }

  // poeira acumulada nas bordas de cada repetição (envelhecimento em faixas)
  for (let i = 0; i < 3; i++) {
    blob(ctx, w, h, rng() * w, rng() * h, 70 + rng() * 60, 'rgba(88,86,80,0.10)');
  }
  noise(ctx, w, h, 1100, 0.05, 2);
}

/**
 * DECK DE MADEIRA (terraço de cobertura): tábuas corridas com veio, topo de junta e
 * variação de tom por tábua. Periódica — repetida em metros pelo `uvScale` do box.
 */
export function drawRoofDeckWoodRepeat(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const rng = mulberry32(seed);
  ctx.fillStyle = '#2f2519';
  ctx.fillRect(0, 0, w, h);

  const boards = 16;
  const bh = h / boards;
  const gap = Math.max(1, h / 256);
  for (let i = 0; i < boards; i++) {
    const y = i * bh;
    const k = 0.84 + rng() * 0.32;
    const warm = 0.94 + rng() * 0.12;
    const r = Math.min(255, (128 * k * warm) | 0);
    const g = Math.min(255, (92 * k) | 0);
    const b = Math.min(255, (62 * k / warm) | 0);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y, w, bh - gap);

    // veio: linhas finas acompanhando a tábua
    const lines = 2 + Math.floor(rng() * 3);
    for (let l = 0; l < lines; l++) {
      const ly = y + 2 + rng() * (bh - gap - 4);
      ctx.fillStyle = rng() > 0.5 ? 'rgba(0,0,0,0.10)' : 'rgba(255,240,220,0.07)';
      ctx.fillRect(rng() * w * 0.4, ly, w * (0.3 + rng() * 0.7), 1);
    }

    // topo de junta entre tábuas de ponta
    const cut = rng() * w;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(cut, y, 1.5, bh - gap);

    // sombra sob a tábua: dá a fresta entre as peças
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, y + bh - gap, w, gap);
  }

  // parafusos de fixação nas linhas de apoio
  for (let i = 0; i < 3; i++) {
    const ly = (i + 0.5) * (h / 3);
    for (let x = (i % 2) * (w / 24); x < w; x += w / 12) {
      ctx.fillStyle = 'rgba(0,0,0,0.30)';
      ctx.fillRect(x, ly, 2, 2);
    }
  }
  noise(ctx, w, h, 1000, 0.045, 2);
}
