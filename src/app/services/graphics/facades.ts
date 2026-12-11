/**
 * FAMÍLIAS DE FACHADA (motor de pintura) e a TABELA do atlas de fachada.
 *
 * CONTRATO
 * - Para que serve: desenhar cada tile do atlas de fachada (`FACADE_ATLAS`, 27 tiles de
 *   prédio + os tiles de CASA de `facade-houses`) e o tile de FAIXA TÉRREA (`drawStoreStrip`,
 *   uma tira de 14 m x 14 m cuja faixa inferior de 3 m é o que a caixa de térreo amostra),
 *   nas três passagens:
 *   diffuse (dia), glow (emissivo da noite) e opacity/roughness.
 * - O que NÃO faz: não conhece `THREE`, não cria `CanvasTexture`, não decide material nem
 *   UV. Quem monta atlas, material e UV continua sendo o `GraphicsService`.
 * - Invariante de alinhamento: a POSIÇÃO e o TAMANHO de cada janela vêm só de `FacadeBand`
 *   (`floors/cols/winW/winH/padY`), nunca de estado nem de sorteio; a variação por janela
 *   usa `unit(seed, idx)` (hash determinístico). Por isso as três passagens desenham a
 *   mesma grade: o glow acende exatamente os vãos que o dia desenhou.
 * - Invariante de custo: a baía métrica é `BAY_PX` px / 3,2 m (35 px/m com 112), então o detalhe
 *   de superfície é desenhado em metros (`px(m)`) e não muda de tamanho com a densidade. Acento
 *   saturado só em detalhe pequeno (toldo, placa, azulejo, veneziana); parede e vidro ficam na
 *   faixa dessaturada GTA IV.
 */
import {
  drawFacade,
  drawFacadeDense, drawFacadeDenseGlow, drawFacadeDenseRoughness, drawFacadeGlow,
  drawFacadeMedical, drawFacadeMedicalGlow, drawFacadeMedicalRoughness, drawFacadeMasp,
  drawFacadeRoughness, shade, noise,
} from './tiles';
import { BAY_PX, FLOOR_PX, px } from './facades/px';
import { FACADE_FAMILIES, FACADE_PALETTE } from '../../models/palette';
import { SPECS, bandGeom } from './facades/facade-types';
import type { FacadePass, FacadeSpec, FacadeTilePainter } from './facades/facade-types';
import { surfaceBrick, surfaceCorrugated, surfaceCurtain, surfacePlaster, weather } from './facades/facade-surfaces';
import {
  featureAzulejo, featureCornice, featureFireEscape, featureLedges, featurePatches,
  featurePiers, featureRibbons, featureRust,
} from './facades/facade-ornaments';
import { paintWindowsDay, paintWindowsGlow, paintWindowsRough } from './facades/facade-windows';
import { HOUSE_ART, HOUSE_SEEDS, HOUSE_TILE_BASE, houseFacadeTile } from './facades/facade-houses';

export { BAY_M, BAY_PX, FLOOR_M, FLOOR_PX } from './facades/px';
export { normalFromCanvas } from './facades/normal-map-canvas';
export { STORE_BAND_M, STORE_PERIOD_M } from './facades/storefront-themes';
export {
  drawStoreYellowStrip, drawStoreYellowStripGlow, drawStoreBrickStrip, drawStoreBrickStripGlow,
  drawStoreStoneStrip, drawStoreStoneStripGlow, drawStoreBurgundyStrip, drawStoreBurgundyStripGlow,
  drawStoreTealStrip, drawStoreTealStripGlow, drawStoreConcreteStrip, drawStoreConcreteStripGlow,
  drawStoreStrip, drawStoreStripGlow, drawStoreAltStrip, drawStoreAltStripGlow,
} from './facades/storefront-wrappers';
export { drawLobbyStrip, drawLobbyStripGlow, drawDockStrip, drawDockStripGlow } from './facades/lobby-dock-strips';
export { HOUSE_ART, HOUSE_DOOR_FRAC, HOUSE_SEEDS, HOUSE_TILE_BASE, HOUSE_TILE_COUNT } from './facades/facade-houses';

export type { FacadeTilePainter } from './facades/facade-types';

/** Primeiro tile de cada família no atlas. As 2 sementes ocupam base..base+1. */
export const FACADE_FAMILY_TILE: Readonly<Record<string, number>> = {
  office: 9,
  glasstower: 11,
  warehouse: 13,
  deco: 15,
  tenement: 17,
  rowhouse: 19,
  veranda: 21,
  shuttered: 23,
  shoplow: 25,
};

/**
 * Sementes por família: 2 (era 4). Cada família continua com 9 famílias x 2 sementes = 18
 * células, mas o atlas encolheu de 57 para 23 células — o que sobra do orçamento foi para a
 * densidade (ver `BAY_PX`), que é o que o usuário vê de perto.
 */
export const FACADE_SEEDS = 2;

/** Tiles de apoio: as posições originais 0-5 continuam reservadas para preservar os índices. */
export const PAINTED_SLOTS = 6;
export const MEDICAL_TILE = 6;
export const DENSE_TILE = 7;
export const MASP_TILE = 8;

/** Total de tiles do atlas (chaves `facade_N`): 0-5 fachadas lisas,
 *  6 civil, 7 densa, 8 MASP, 9-26 as 9 famílias com 2 sementes, 27+ as construções de CASA
 *  (`facade-houses`, 7 construções x 2 sementes). */
export const FACADE_TILE_COUNT = HOUSE_TILE_BASE + HOUSE_ART.length * HOUSE_SEEDS;

/** Tamanho em pixels do tile de um pintor, na grade métrica. */
export function facadeTileSize(t: FacadeTilePainter): [number, number] {
  return [t.cols * BAY_PX, t.rows * FLOOR_PX];
}

function paintFacade(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number, spec: FacadeSpec, pass: FacadePass): void {
  const colors = FACADE_FAMILIES[spec.family];
  const wall = colors.walls[seed % 4];

  if (pass === 'glow') {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    paintWindowsGlow(ctx, w, h, spec, seed);
    if (spec.features.includes('fireEscape')) featureFireEscape(ctx, w, h, spec, seed, true);
    return;
  }

  if (pass === 'rough') {
    ctx.fillStyle = `rgb(${spec.roughBase},${spec.roughBase},${spec.roughBase})`;
    ctx.fillRect(0, 0, w, h);
    if (spec.surface === 'curtain') surfaceCurtain(ctx, w, h, shade(wall, 1.4), `rgb(${spec.roughGlass},${spec.roughGlass},${spec.roughGlass})`, spec.band);
    paintWindowsRough(ctx, w, h, spec, seed);
    if (spec.features.includes('piers')) {
      const g = bandGeom(w, h, spec.band);
      ctx.fillStyle = 'rgb(215,215,215)';
      for (let c = 0; c <= spec.band.cols; c++) ctx.fillRect(Math.max(0, c * g.cw - px(0.03)), 0, px(0.06), h);
    }
    noise(ctx, w, h, 70, 0.09, px(0.06));
    return;
  }

  if (spec.surface === 'brick') surfaceBrick(ctx, w, h, wall, seed);
  else if (spec.surface === 'corrugated') surfaceCorrugated(ctx, w, h, wall, seed);
  else if (spec.surface === 'curtain') surfaceCurtain(ctx, w, h, wall, colors.glass, spec.band);
  else surfacePlaster(ctx, w, h, wall, seed);

  if (spec.features.includes('patches')) featurePatches(ctx, w, h, seed, wall);
  if (spec.features.includes('piers')) featurePiers(ctx, w, h, spec, wall);
  if (spec.features.includes('ribbons')) featureRibbons(ctx, w, h, spec, colors.glass);
  if (spec.features.includes('azulejo')) featureAzulejo(ctx, w, h, spec, colors.accent, seed);
  if (spec.features.includes('ledges')) featureLedges(ctx, w, h, spec, colors.detail);
  paintWindowsDay(ctx, w, h, spec, seed);
  if (spec.features.includes('rust')) featureRust(ctx, w, h, seed, colors.accent);
  if (spec.features.includes('fireEscape')) featureFireEscape(ctx, w, h, spec, seed, false);
  if (spec.features.includes('cornice')) featureCornice(ctx, w, h, colors.detail, spec.features.includes('dentils'));
  weather(ctx, w, h, seed);
}

function familyTile(spec: FacadeSpec, seedIndex: number): FacadeTilePainter {
  const seed = 1000 + (FACADE_FAMILY_TILE[spec.id] + seedIndex) * 977;
  return {
    cols: spec.band.cols,
    rows: spec.band.floors,
    draw: (ctx, w, h) => paintFacade(ctx, w, h, seed, spec, 'day'),
    glow: (ctx, w, h) => paintFacade(ctx, w, h, seed, spec, 'glow'),
    rough: (ctx, w, h) => paintFacade(ctx, w, h, seed, spec, 'rough'),
  };
}

/** Fachada lisa do repertório `plain`. */
function plainTile(paletteIndex: number): FacadeTilePainter {
  const seed = 1000 + paletteIndex * 977;
  const pal = FACADE_PALETTE[paletteIndex % 8];
  return {
    cols: 6, rows: 4,
    draw: (ctx, w, h) => drawFacade(ctx, w, h, pal, seed, false),
    glow: (ctx, w, h) => drawFacadeGlow(ctx, w, h, pal, seed),
    rough: (ctx, w, h) => drawFacadeRoughness(ctx, w, h, seed, false),
  };
}

function medicalTile(): FacadeTilePainter {
  return {
    cols: 8, rows: 5,
    draw: (ctx, w, h) => drawFacadeMedical(ctx, w, h),
    glow: (ctx, w, h) => drawFacadeMedicalGlow(ctx, w, h, 3000),
    rough: (ctx, w, h) => drawFacadeMedicalRoughness(ctx, w, h),
  };
}

function denseTile(): FacadeTilePainter {
  const seed = 5000;
  const pal = FACADE_PALETTE[0];
  return {
    cols: 8, rows: 6,
    draw: (ctx, w, h) => drawFacadeDense(ctx, w, h, pal, seed),
    glow: (ctx, w, h) => drawFacadeDenseGlow(ctx, w, h, pal, seed),
    rough: (ctx, w, h) => drawFacadeDenseRoughness(ctx, w, h, seed),
  };
}

function maspTile(): FacadeTilePainter {
  return {
    cols: 1, rows: 1,
    draw: (ctx, w, h) => drawFacadeMasp(ctx, w, h),
    glow: (ctx, w, h) => { ctx.fillStyle = '#000000'; ctx.fillRect(0, 0, w, h); },
    rough: (ctx, w, h) => { ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, w, h); },
  };
}

/** Duas células lisas compartilhadas pelos 6 slots originais. */
const PLAIN_CELLS: readonly FacadeTilePainter[] = [plainTile(0), plainTile(1)];

function buildFacadeAtlas(): readonly FacadeTilePainter[] {
  const out: FacadeTilePainter[] = new Array<FacadeTilePainter>(FACADE_TILE_COUNT);
  for (let i = 0; i < PAINTED_SLOTS; i++) out[i] = PLAIN_CELLS[i % PLAIN_CELLS.length];
  out[MEDICAL_TILE] = medicalTile();
  out[DENSE_TILE] = denseTile();
  out[MASP_TILE] = maspTile();
  for (const spec of SPECS) {
    const base = FACADE_FAMILY_TILE[spec.id];
    for (let k = 0; k < FACADE_SEEDS; k++) out[base + k] = familyTile(spec, k);
  }
  // Casas: construção própria, nunca uma família de prédio (ver `facades/facade-houses`).
  for (let s = 0; s < HOUSE_ART.length; s++) {
    for (let k = 0; k < HOUSE_SEEDS; k++) out[HOUSE_TILE_BASE + s * HOUSE_SEEDS + k] = houseFacadeTile(HOUSE_ART[s], k);
  }
  return out;
}

/** Tabela do atlas de fachada: índice = tile (chave `facade_N`), usado pelo GraphicsService. */
export const FACADE_ATLAS: readonly FacadeTilePainter[] = buildFacadeAtlas();

/**
 * Células distintas do atlas (arte desenhada uma vez por referência repetida): é o que o layout
 * empacota, então os 6 slots originais custam 2 células em vez de 6.
 */
export const FACADE_ATLAS_CELLS: readonly FacadeTilePainter[] = (() => {
  const cells: FacadeTilePainter[] = [];
  for (const t of FACADE_ATLAS) if (cells.indexOf(t) < 0) cells.push(t);
  return cells;
})();

/** Índice do tile -> célula empacotada (tiles que compartilham arte apontam para a mesma). */
export const FACADE_TILE_CELL: readonly number[] =
  FACADE_ATLAS.map((t) => FACADE_ATLAS_CELLS.indexOf(t));

