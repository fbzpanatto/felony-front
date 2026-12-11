/**
 * CONSTRUÇÃO DAS CASAS — parede + janela próprias, separadas das fachadas de prédio.
 *
 * CONTRATO
 * - Para que serve: as 7 construções residenciais (reboco pintado, tijolo à vista, madeira,
 *   pedra, azulejo, colonial e moderna), cada uma com `HOUSE_SEEDS` sementes de cor de parede.
 *   São tiles do atlas de fachada, a partir de `HOUSE_TILE_BASE` — nunca uma família de prédio.
 * - O que NÃO faz: não conhece `THREE`, não decide material/UV e não toca em `SPECS` (as
 *   famílias dos prédios). `facades.ts` encaixa estes tiles no atlas; `facade-lookup` resolve
 *   `facade_N` para o rect do atlas.
 * - Grade: 2 baías de 3,2 m por UM pavimento de 3,5 m. Uma linha só é o certo para casa: a
 *   casca (`facadeShell`) empilha um bloco por pavimento e, num térreo de 1 pavimento, o recorte
 *   `v0` do bloco também cai nessa única linha. A mesma arte serve de térreo e de andar de cima,
 *   e o tile custa metade dos pixels de um tile de 2 linhas.
 * - Invariante da porta: a janela fica à ESQUERDA da baía e a metade direita é parede lisa. É ali
 *   que a porta 3D cai (`HOUSE_DOOR_FRAC`, usado por `city/houses.ts`), então porta e janela
 *   pintada nunca se sobrepõem — nem num térreo, nem num sobrado.
 * - Invariante de alinhamento: as três passagens (dia, glow, roughness) percorrem a MESMA grade
 *   (`eachHouseWindow`); a variação por vão vem só de `unit(seed, idx)`, nunca de sorteio.
 */
import { shade, windowColor, windowGlowColor } from '../tiles';
import { WINDOW_NIGHT, WINDOW_NIGHT_HI } from '../../../models/palette';
import { unit } from './facade-types';
import { px } from './px';
import type { FacadeTilePainter } from './facade-types';

/** Baías por tile (6,4 m) e pavimentos por tile (3,5 m: um pavimento). */
export const HOUSE_COLS = 2;
export const HOUSE_ROWS = 1;
/** Sementes por construção: a semente escolhe a cor da parede. */
export const HOUSE_SEEDS = 2;
/** Primeiro tile de casa: 6 slots pintados + civil + densa + MASP + 9 famílias x 2 sementes. */
export const HOUSE_TILE_BASE = 27;
/** Fração da baía onde cai o eixo da porta do térreo (dali para a direita é parede lisa). */
export const HOUSE_DOOR_FRAC = 0.8;

type HouseSurface = 'render' | 'brick' | 'clapboard' | 'stone' | 'azulejo' | 'stucco' | 'smooth';
type HouseLintel = 'none' | 'wood' | 'stone';
type HouseMuntins = 'none' | 'v' | 'both';

/** Janela em METROS, medida do piso do pavimento; `c` é o centro como fração da baía. */
interface BayWindow {
  readonly w: number;
  readonly sill: number;
  readonly head: number;
  readonly c: number;
}

export interface HouseArt {
  readonly id: string;
  /** Material sólido da casa (embasamento, oitão, alpendre, garagem). */
  readonly trim: string;
  /** Cores de parede por semente. */
  readonly walls: readonly string[];
  readonly casing: string;
  readonly sash: string;
  readonly glass: string;
  /** Grade de ferro na frente do vidro (janela de rua). */
  readonly guard: string | null;
  /** Veneziana recolhida SOBRE a folha esquerda (dentro do vão, nunca para fora dele). */
  readonly louver: string | null;
  readonly accent: string;
  readonly surface: HouseSurface;
  readonly lintel: HouseLintel;
  readonly muntins: HouseMuntins;
  readonly casingM: number;
  readonly sashM: number;
  readonly win: BayWindow;
  readonly litProb: number;
  readonly roughBase: number;
  readonly roughGlass: number;
}

export const HOUSE_ART: readonly HouseArt[] = [
  {
    id: 'reboco', trim: 'sand',
    walls: ['#cdbb9c', '#d8c8ab', '#c1ad8e', '#d2c0a2'],
    casing: '#f3eddf', sash: '#e7dfcd', glass: '#2b3138',
    guard: null, louver: '#4f6b54', accent: '#8a5a3c',
    surface: 'render', lintel: 'wood', muntins: 'v', casingM: 0.10, sashM: 0.06,
    win: { w: 1.45, sill: 1.15, head: 2.65, c: 0.30 },
    litProb: 0.62, roughBase: 202, roughGlass: 22,
  },
  {
    id: 'tijolo', trim: 'brick',
    walls: ['#94695a', '#9c7262', '#8a6152', '#98705f'],
    casing: '#eae2d2', sash: '#f1ebde', glass: '#2a2f34',
    guard: null, louver: null, accent: '#c2703a',
    surface: 'brick', lintel: 'stone', muntins: 'both', casingM: 0.08, sashM: 0.05,
    win: { w: 1.50, sill: 1.05, head: 2.50, c: 0.30 },
    litProb: 0.58, roughBase: 210, roughGlass: 24,
  },
  {
    id: 'madeira', trim: 'wood',
    walls: ['#a9bcbc', '#b6c6c2', '#9fb2b2', '#bcc9c2'],
    casing: '#f4f1e6', sash: '#f4f1e6', glass: '#2b3238',
    guard: null, louver: null, accent: '#7a5a3c',
    surface: 'clapboard', lintel: 'wood', muntins: 'both', casingM: 0.12, sashM: 0.05,
    win: { w: 1.45, sill: 1.10, head: 2.55, c: 0.29 },
    litProb: 0.60, roughBase: 196, roughGlass: 22,
  },
  {
    id: 'pedra', trim: 'marble',
    walls: ['#b0a48c', '#bcb098', '#a39781', '#b6aa92'],
    casing: '#dcd0b8', sash: '#4a3c30', glass: '#262c31',
    guard: null, louver: null, accent: '#6a5a44',
    surface: 'stone', lintel: 'stone', muntins: 'v', casingM: 0.14, sashM: 0.06,
    win: { w: 1.15, sill: 1.20, head: 2.35, c: 0.28 },
    litProb: 0.54, roughBase: 214, roughGlass: 26,
  },
  {
    id: 'azulejo', trim: 'marble',
    walls: ['#d6cdbb', '#e0d8c6', '#cabfa9', '#dad2c0'],
    casing: '#f4f0e4', sash: '#eae4d4', glass: '#2a3138',
    guard: '#3a3a3c', louver: null, accent: '#3a5f8a',
    surface: 'azulejo', lintel: 'wood', muntins: 'v', casingM: 0.09, sashM: 0.05,
    win: { w: 1.30, sill: 1.10, head: 2.45, c: 0.29 },
    litProb: 0.64, roughBase: 198, roughGlass: 20,
  },
  {
    id: 'colonial', trim: 'sand',
    walls: ['#e0c9a8', '#dcb9a4', '#e6d6b4', '#d9c1a4'],
    casing: '#fbf6ea', sash: '#f7f0e0', glass: '#2d3238',
    guard: '#3a3a3c', louver: '#7a4a3a', accent: '#8a3a2e',
    surface: 'stucco', lintel: 'wood', muntins: 'v', casingM: 0.10, sashM: 0.05,
    win: { w: 1.10, sill: 1.20, head: 2.80, c: 0.28 },
    litProb: 0.68, roughBase: 200, roughGlass: 20,
  },
  {
    id: 'moderna', trim: 'concrete',
    walls: ['#ded9cf', '#e6e1d7', '#d3cec4', '#dcd6ca'],
    casing: '#3d4043', sash: '#4a4d51', glass: '#37454c',
    guard: null, louver: null, accent: '#6a6d70',
    surface: 'smooth', lintel: 'none', muntins: 'none', casingM: 0.06, sashM: 0.03,
    win: { w: 1.45, sill: 1.00, head: 2.40, c: 0.31 },
    litProb: 0.56, roughBase: 190, roughGlass: 18,
  },
];

/** Total de tiles de casa (construções x sementes). */
export const HOUSE_TILE_COUNT = HOUSE_ART.length * HOUSE_SEEDS;

interface WinGeo {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly row: number;
  readonly col: number;
}

/** Percorre a grade inteira do tile: nenhuma janela é omitida (a variação é por vão). */
function eachHouseWindow(w: number, h: number, art: HouseArt, cb: (g: WinGeo, idx: number) => void): void {
  const cw = w / HOUSE_COLS;
  const fh = h / HOUSE_ROWS;
  const ww = px(art.win.w);
  const wh = px(art.win.head - art.win.sill);
  for (let row = 0; row < HOUSE_ROWS; row++) {
    for (let col = 0; col < HOUSE_COLS; col++) {
      const x = col * cw + art.win.c * cw - ww / 2;
      const y = row * fh + fh - px(art.win.head);
      cb({ x, y, w: ww, h: wh, row, col }, row * HOUSE_COLS + col);
    }
  }
}

/** A veneziana recolhida cobre a folha esquerda (uma de duas), nunca o vão inteiro. */
function louverClosed(art: HouseArt, g: WinGeo, seed: number, idx: number): boolean {
  return art.louver !== null && g.col === 1 && unit(seed, 400 + idx) > 0.45;
}

function drawHouseWindow(ctx: CanvasRenderingContext2D, g: WinGeo, art: HouseArt, seed: number, idx: number): void {
  const casing = px(art.casingM);
  const frame = px(art.sashM);
  const hair = Math.max(1, px(0.03));
  const bar = Math.max(1, px(0.035));
  const r = unit(seed, 200 + idx);

  // vão rebaixado: sombra na borda do caixilho
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.fillRect(g.x - casing - hair, g.y - casing - hair, g.w + 2 * (casing + hair), g.h + 2 * (casing + hair));

  // caixilho pintado (guarda-pó), com sombra na base
  ctx.fillStyle = art.casing;
  ctx.fillRect(g.x - casing, g.y - casing, g.w + 2 * casing, g.h + 2 * casing);
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.fillRect(g.x - casing, g.y + g.h + casing - hair, g.w + 2 * casing, hair);

  // folha: moldura interna + vidro + reflexo de céu
  ctx.fillStyle = art.sash;
  ctx.fillRect(g.x - frame, g.y - frame, g.w + 2 * frame, g.h + 2 * frame);
  ctx.fillStyle = r > 0.86 ? shade(art.glass, 1.5) : windowColor(r);
  ctx.fillRect(g.x, g.y, g.w, g.h);
  const grad = ctx.createLinearGradient(g.x, g.y, g.x + g.w, g.y + g.h);
  grad.addColorStop(0, 'rgba(255,255,255,0.24)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.05)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(g.x, g.y, g.w, g.h);

  // cortina: detalhe de casa morada, não de prédio
  const curtain = unit(seed, 500 + idx);
  if (curtain > 0.56) {
    ctx.fillStyle = 'rgba(232,226,210,0.18)';
    ctx.fillRect(g.x, g.y, g.w * (0.20 + 0.18 * curtain), g.h);
  }

  // caixas (muntins)
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  if (art.muntins !== 'none') ctx.fillRect(g.x + g.w * 0.5 - bar / 2, g.y, bar, g.h);
  if (art.muntins === 'both') ctx.fillRect(g.x, g.y + g.h * 0.42, g.w, bar);

  // verga, peitoril saliente com pingadeira
  if (art.lintel !== 'none') {
    const lh = px(0.10);
    ctx.fillStyle = art.lintel === 'wood' ? shade(art.casing, 0.88) : shade(art.casing, 0.94);
    ctx.fillRect(g.x - casing - px(0.05), g.y - casing - lh, g.w + 2 * casing + px(0.10), lh);
  }
  const sillH = px(0.10);
  const sy = g.y + g.h + casing;
  const sw = g.w + 2 * casing + px(0.10);
  const sx0 = g.x - casing - px(0.05);
  ctx.fillStyle = shade(art.casing, 0.96);
  ctx.fillRect(sx0, sy, sw, sillH);
  ctx.fillStyle = 'rgba(255,255,255,0.26)';
  ctx.fillRect(sx0, sy, sw, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.fillRect(sx0, sy + sillH, sw, Math.max(1, px(0.03)));

  // veneziana recolhida sobre a folha esquerda (por dentro do caixilho)
  if (louverClosed(art, g, seed, idx) && art.louver) {
    const lw = g.w * 0.47;
    ctx.fillStyle = art.louver;
    ctx.fillRect(g.x, g.y - frame, lw, g.h + 2 * frame);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    for (let ly = hair; ly < g.h + 2 * frame; ly += px(0.075)) ctx.fillRect(g.x, g.y - frame + ly, lw, Math.max(1, px(0.024)));
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(g.x + lw, g.y - frame, hair, g.h + 2 * frame);
  }

  // grade de ferro (janela de rua)
  if (art.guard) {
    ctx.fillStyle = art.guard;
    const gw = Math.max(1, px(0.025));
    for (let bx = g.x + px(0.07); bx < g.x + g.w - gw; bx += px(0.15)) ctx.fillRect(bx, g.y, gw, g.h);
    for (const k of [0.34, 0.7]) ctx.fillRect(g.x - px(0.03), g.y + g.h * k, g.w + px(0.06), gw);
  }
}

/** Reboco pintado de casa: desempenadeira, manchas de umidade e pintura batida do sol. */
function surfaceRender(ctx: CanvasRenderingContext2D, w: number, h: number, wall: string, seed: number): void {
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, w, h);
  // nuvens de desempenadeira (elipse, não retângulo: retângulo lê como remendo)
  for (let i = 0; i < 26; i++) {
    const a = unit(seed, 40 + i * 3);
    const b = unit(seed, 41 + i * 3);
    const rx = w * (0.04 + 0.11 * b);
    const ry = h * (0.008 + 0.022 * a);
    ctx.beginPath();
    ctx.ellipse(b * w, a * h, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = a > 0.5 ? 'rgba(255,255,255,0.026)' : 'rgba(0,0,0,0.026)';
    ctx.fill();
  }
}

/** Tijolo à vista: fiada de 22 cm, junta clara e variação de queima por tijolo. */
function surfaceBrick(ctx: CanvasRenderingContext2D, w: number, h: number, wall: string, seed: number): void {
  ctx.fillStyle = shade(wall, 1.28);
  ctx.fillRect(0, 0, w, h);
  const rowH = px(0.22);
  const brickW = px(0.46);
  const joint = Math.max(1, px(0.016));
  let row = 0;
  for (let y = 0; y < h; y += rowH, row++) {
    const off = row % 2 ? brickW * 0.5 : 0;
    for (let x = -brickW + off; x < w; x += brickW) {
      const k = unit(seed, 900 + row * 37 + Math.round(x));
      ctx.fillStyle = shade(wall, 0.82 + k * 0.3);
      ctx.fillRect(x + joint, y + joint, brickW - 2 * joint, rowH - 2 * joint);
      ctx.fillStyle = 'rgba(0,0,0,0.10)';
      ctx.fillRect(x + joint, y + rowH - joint - 1, brickW - 2 * joint, 1);
    }
  }
}

/** Tábua horizontal (clapboard): sombra na sobreposição e topo iluminado. */
function surfaceClapboard(ctx: CanvasRenderingContext2D, w: number, h: number, wall: string, seed: number): void {
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, w, h);
  const board = px(0.20);
  const lip = Math.max(1, px(0.028));
  let i = 0;
  for (let y = 0; y < h; y += board, i++) {
    const k = unit(seed, 300 + i);
    ctx.fillStyle = shade(wall, 0.95 + k * 0.11);
    ctx.fillRect(0, y, w, board - lip);
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    ctx.fillRect(0, y, w, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.24)';
    ctx.fillRect(0, y + board - lip, w, lip);
  }
  // emendas verticais das tábuas, alternadas por fiada
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let y = 0, j = 0; y < h; y += board, j++) {
    const x = ((j % 2 ? 0.62 : 0.28) + 0.2 * unit(seed, 340 + j)) * w;
    ctx.fillRect(x, y, Math.max(1, px(0.02)), board - lip);
  }
}

/** Pedra aparente: fiadas de altura variável, blocos irregulares e tom por pedra. */
function surfaceStone(ctx: CanvasRenderingContext2D, w: number, h: number, wall: string, seed: number): void {
  ctx.fillStyle = shade(wall, 0.5);
  ctx.fillRect(0, 0, w, h);
  let row = 0;
  let y = 0;
  while (y < h) {
    const rowH = px(0.24 + unit(seed, 480 + row) * 0.14);
    let x = row % 2 ? -px(0.3) : -px(0.1);
    while (x < w) {
      const k = unit(seed, 500 + row * 53 + Math.round(x));
      const tone = unit(seed, 540 + row * 53 + Math.round(x));
      const sw = px(0.24 + k * 0.5);
      ctx.fillStyle = shade(wall, 0.74 + tone * 0.44);
      ctx.fillRect(x + px(0.02), y + px(0.02), sw - px(0.04), rowH - px(0.04));
      ctx.fillStyle = 'rgba(255,255,255,0.09)';
      ctx.fillRect(x + px(0.02), y + px(0.02), sw - px(0.04), 1);
      ctx.fillStyle = 'rgba(0,0,0,0.13)';
      ctx.fillRect(x + px(0.02), y + rowH - px(0.05), sw - px(0.04), px(0.03));
      x += sw;
    }
    y += rowH;
    row++;
  }
}

/** Azulejo: rodapé de azulejo até 1,35 m acima do piso do pavimento, com faixa azul de arremate. */
function surfaceAzulejo(ctx: CanvasRenderingContext2D, w: number, h: number, wall: string, seed: number, accent: string): void {
  surfaceRender(ctx, w, h, wall, seed);
  const tile = px(0.20);
  const pale = shade(accent, 1.9);
  const ink = shade(accent, 1.15);
  const y1 = h - px(0.30);
  const y0 = y1 - px(1.20);
  for (let y = y0; y < y1; y += tile) {
    for (let x = 0; x < w; x += tile) {
      // azulejo branco com padrão azul (não xadrez de piscina)
      ctx.fillStyle = (Math.round(x / tile) + Math.round(y / tile)) % 2 === 0 ? '#eef2f2' : pale;
      ctx.fillRect(x, y, tile - 1, tile - 1);
      ctx.fillStyle = ink;
      ctx.fillRect(x + tile * 0.5 - px(0.03), y + tile * 0.16, px(0.06), tile * 0.68);
      ctx.fillRect(x + tile * 0.16, y + tile * 0.5 - px(0.03), tile * 0.68, px(0.06));
    }
  }
  ctx.fillStyle = accent;
  ctx.fillRect(0, y0 - px(0.14), w, px(0.14));
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, y0 - 1, w, 1);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(0, y1 - 1, w, 1);
}

/** Colonial luso-brasileira: cal/tinta lavada e pilastras nas divisas das baías. */
function surfaceStucco(ctx: CanvasRenderingContext2D, w: number, h: number, wall: string, seed: number): void {
  surfaceRender(ctx, w, h, wall, seed);
  const pillar = px(0.22);
  for (const x of [0, w - pillar]) {
    ctx.fillStyle = shade(wall, 1.12);
    ctx.fillRect(x, 0, pillar, h);
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(x === 0 ? pillar - 1 : x, 0, 1, h);
  }
}

/** Moderna: reboco liso (sem ornamento) e junta horizontal em cada pavimento. */
function surfaceSmooth(ctx: CanvasRenderingContext2D, w: number, h: number, wall: string, seed: number): void {
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 8; i++) {
    const a = unit(seed, 60 + i * 7);
    const b = unit(seed, 61 + i * 7);
    ctx.fillStyle = 'rgba(0,0,0,0.035)';
    ctx.fillRect(b * w * 0.9, a * h * 0.9, w * (0.05 + 0.14 * a), h * (0.02 + 0.04 * b));
  }
  // vinco de dilatação vertical na divisa da baía: moderno = parede limpa, sem ornamento
  ctx.fillStyle = 'rgba(0,0,0,0.07)';
  ctx.fillRect(w - 1, 0, 1, h);
}

/**
 * Embasamento do pavimento: cinta escura + sombra. Como o tile é de UM pavimento e a casca
 * repete esse bloco a cada andar, o pé-da-parede cai sempre no piso — e o andar de cima ganha
 * a cinta entre pavimentos de graça.
 */
function houseBase(ctx: CanvasRenderingContext2D, w: number, h: number, wall: string): void {
  const ph = px(0.30);
  const y = h - ph;
  ctx.fillStyle = shade(wall, 0.66);
  ctx.fillRect(0, y, w, ph);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(0, y, w, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  ctx.fillRect(0, y - Math.max(1, px(0.03)), w, Math.max(1, px(0.03)));
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  for (let x = px(1.05); x < w; x += px(1.1)) ctx.fillRect(x, y, 1, ph);
}

/** Desgaste de casa morada: sombra do beiral, escorrido sob o peitoril, sujeira na base. */
function houseWear(ctx: CanvasRenderingContext2D, w: number, h: number, art: HouseArt): void {
  const eave = px(0.34);
  const eg = ctx.createLinearGradient(0, 0, 0, eave);
  eg.addColorStop(0, 'rgba(0,0,0,0.20)');
  eg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = eg;
  ctx.fillRect(0, 0, w, eave);

  const casing = px(art.casingM);
  eachHouseWindow(w, h, art, (g) => {
    const top = g.y + g.h + casing + px(0.14);
    const len = px(0.6);
    const sg = ctx.createLinearGradient(0, top, 0, top + len);
    sg.addColorStop(0, 'rgba(18,16,12,0.13)');
    sg.addColorStop(1, 'rgba(18,16,12,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(g.x - casing, top, g.w + 2 * casing, len);
  });
}

function paintHouse(ctx: CanvasRenderingContext2D, w: number, h: number, art: HouseArt, wall: string, seed: number): void {
  if (art.surface === 'brick') surfaceBrick(ctx, w, h, wall, seed);
  else if (art.surface === 'clapboard') surfaceClapboard(ctx, w, h, wall, seed);
  else if (art.surface === 'stone') surfaceStone(ctx, w, h, wall, seed);
  else if (art.surface === 'azulejo') surfaceAzulejo(ctx, w, h, wall, seed, art.accent);
  else if (art.surface === 'stucco') surfaceStucco(ctx, w, h, wall, seed);
  else if (art.surface === 'smooth') surfaceSmooth(ctx, w, h, wall, seed);
  else surfaceRender(ctx, w, h, wall, seed);

  if (art.surface !== 'stone') houseBase(ctx, w, h, wall);
  eachHouseWindow(w, h, art, (g, idx) => drawHouseWindow(ctx, g, art, seed, idx));
  houseWear(ctx, w, h, art);
}

function paintHouseGlow(ctx: CanvasRenderingContext2D, w: number, h: number, art: HouseArt, seed: number): void {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  const bar = Math.max(1, px(0.035));
  eachHouseWindow(w, h, art, (g, idx) => {
    if (unit(seed, 2100 + idx) > art.litProb) return;
    const r = unit(seed, 200 + idx);
    const col = r > 0.92 ? WINDOW_NIGHT_HI : (windowGlowColor(r) ?? WINDOW_NIGHT);
    const litW = louverClosed(art, g, seed, idx) ? g.w * 0.53 : g.w;
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = col;
    ctx.fillRect(g.x - px(0.10), g.y - px(0.10), g.w + px(0.20), g.h + px(0.20));
    ctx.globalAlpha = 1;
    ctx.fillRect(g.x + g.w - litW, g.y, litW, g.h);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    if (art.muntins !== 'none') ctx.fillRect(g.x + g.w * 0.5 - bar / 2, g.y, bar, g.h);
    if (art.muntins === 'both') ctx.fillRect(g.x, g.y + g.h * 0.42, g.w, bar);
    if (louverClosed(art, g, seed, idx)) ctx.fillRect(g.x, g.y, g.w * 0.47, g.h);
    if (art.guard) {
      for (let bx = g.x + px(0.07); bx < g.x + g.w; bx += px(0.15)) ctx.fillRect(bx, g.y, Math.max(1, px(0.025)), g.h);
    }
  });
}

function paintHouseRough(ctx: CanvasRenderingContext2D, w: number, h: number, art: HouseArt): void {
  const base = `rgb(${art.roughBase},${art.roughBase},${art.roughBase})`;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  const casing = px(art.casingM);
  eachHouseWindow(w, h, art, (g) => {
    ctx.fillStyle = base;
    ctx.fillRect(g.x - casing, g.y - casing, g.w + 2 * casing, g.h + 2 * casing);
    const v = art.roughGlass;
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(g.x, g.y, g.w, g.h);
  });
}

/** Tile de uma construção de casa, na semente pedida (escolhe a cor de parede). */
export function houseFacadeTile(art: HouseArt, seedIndex: number): FacadeTilePainter {
  const walls = art.walls;
  const wall = walls[((seedIndex % walls.length) + walls.length) % walls.length];
  const seed = 7300 + (HOUSE_ART.indexOf(art) * HOUSE_SEEDS + seedIndex) * 977;
  return {
    cols: HOUSE_COLS,
    rows: HOUSE_ROWS,
    draw: (ctx, w, h) => paintHouse(ctx, w, h, art, wall, seed),
    glow: (ctx, w, h) => paintHouseGlow(ctx, w, h, art, seed),
    rough: (ctx, w, h) => paintHouseRough(ctx, w, h, art),
  };
}
