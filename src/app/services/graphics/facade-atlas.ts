import * as THREE from 'three';
import { ART_STYLE } from '../../models/art-style';
import { FACADE_PALETTE } from '../../models/palette';
import {
  drawApronTile, drawGrassTile, drawRoof, drawRoofGravel, drawRoofGreen, drawRoofMetal,
  drawRoofTile, drawSidewalkTile,
} from './tiles';
import {
  FACADE_ATLAS_CELLS, facadeTileSize, drawStoreStrip, drawStoreStripGlow,
  drawStoreAltStrip, drawStoreAltStripGlow, drawStoreYellowStrip, drawStoreYellowStripGlow,
  drawStoreBrickStrip, drawStoreBrickStripGlow, drawStoreStoneStrip, drawStoreStoneStripGlow,
  drawStoreBurgundyStrip, drawStoreBurgundyStripGlow, drawStoreTealStrip, drawStoreTealStripGlow,
  drawStoreConcreteStrip, drawStoreConcreteStripGlow, drawLobbyStrip, drawLobbyStripGlow,
  drawDockStrip, drawDockStripGlow, normalFromCanvas,
} from './facades';
import { makeCanvas, canvasTexture, atlasTexture } from './canvas-texture';

/** Layout de um atlas: tiles de tamanho variável em grade de linhas + rect uv normalizado de cada tile. */
export interface AtlasLayout {
  readonly w: number;
  readonly h: number;
  readonly pad: number;
  readonly x: readonly number[];
  readonly y: readonly number[];
  readonly size: readonly [number, number][];
  readonly rect: readonly [number, number, number, number][];
}

export interface FacadeAtlasContext {
  readonly tex: Record<string, THREE.Texture>;
  readonly mat: Record<string, THREE.Material>;
  readonly renderer: () => THREE.WebGLRenderer;
}

/** Padding do atlas (px): a borda do tile é repetida na margem para o mipmap não puxar o vizinho. */
const ATLAS_PAD = 12;
/**
 * Largura máxima do canvas do atlas. 3072 é o melhor corte medido para a estante ordenada por
 * altura: 2748 x 2778 com 1.18x de vão, contra 1.40x a 4096 (as duas dimensões ficam < 4096).
 */
const ATLAS_MAX_W = 3072;
/** Telhado e chão: tile quadrado de 128 px (arte simples, densidade própria). */
const ATLAS_TILE_PLAIN = 128;
/** Rugosidade e normal map: metade da difusa, com o mesmo rect normalizado. */
const ATLAS_MASK_SCALE = 0.5;

/** Faixas térreas procedurais (desenhadas no canvas): lojas harmonizadas por família, lobby corporativo e docas industriais. */
export const STORE_STYLE_KEYS = [
  'paint_store',
  'paint_store_alt',
  'paint_store_yellow',
  'paint_store_brick',
  'paint_store_stone',
  'paint_store_burgundy',
  'paint_store_teal',
  'paint_store_concrete',
  'paint_lobby',
  'paint_dock',
] as const;
export const STORE_STYLE_KEY = 'paint_store_yellow';

/** Grade real de cada estilo pintado (medida nas imagens): colunas x pavimentos. */
export const PAINTED_GRID: Readonly<Record<string, { cols: number; rows: number }>> = {
  paint_store: { cols: 4, rows: 1 },
  paint_store_alt: { cols: 4, rows: 1 },
  paint_store_yellow: { cols: 4, rows: 1 },
  paint_store_brick: { cols: 4, rows: 1 },
  paint_store_stone: { cols: 4, rows: 1 },
  paint_store_burgundy: { cols: 4, rows: 1 },
  paint_store_teal: { cols: 4, rows: 1 },
  paint_store_concrete: { cols: 4, rows: 1 },
  paint_lobby: { cols: 4, rows: 1 },
  paint_dock: { cols: 4, rows: 1 },
};

export class FacadeAtlasBuilder {
  /** Layout (rect uv) de cada atlas construído no boot: fachada, glow, roughness, telhado e chão. */
  readonly atlas: Record<string, AtlasLayout> = {};

  readonly paintedMats: THREE.MeshStandardMaterial[] = [];

  private readonly FACADE_PALETTE = FACADE_PALETTE;

  constructor(private readonly ctx: FacadeAtlasContext) {}

  buildPaintedFacades(): void {
    if (!ART_STYLE.paintedFacades) return;
    this.buildStoreStyles();
  }

  private createStripMaterial(
    key: string,
    drawDiffuse: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
    drawGlow: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
    roughness = 0.92,
    metalness = 0.0,
  ): void {
    const S = 1024;
    const diffuse = makeCanvas(S, S);
    const glow = makeCanvas(S, S);
    const dctx = diffuse.getContext('2d');
    const gctx = glow.getContext('2d');
    if (!dctx || !gctx) return;
    drawDiffuse(dctx, S, S);
    drawGlow(gctx, S, S);
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 0.0,
      roughness,
      metalness,
      envMapIntensity: 0.10,
    });
    material.map = this.canvasTexture(diffuse, true, true);
    material.emissiveMap = this.canvasTexture(glow, true, true);
    material.normalMap = this.canvasTexture(normalFromCanvas(diffuse, 1.6, 0.5), true, false);
    material.normalScale.set(0.6, 0.6);
    material.needsUpdate = true;
    this.ctx.mat[key] = material;
    this.paintedMats.push(material);
  }

  /** Térreos procedurais: lojas harmonizadas por família, lobby de vidro e docas industriais. */
  private buildStoreStyles(): void {
    this.createStripMaterial('paint_store_yellow', drawStoreYellowStrip, drawStoreYellowStripGlow, 0.92, 0.0);
    this.createStripMaterial('paint_store_brick', drawStoreBrickStrip, drawStoreBrickStripGlow, 0.92, 0.0);
    this.createStripMaterial('paint_store_stone', drawStoreStoneStrip, drawStoreStoneStripGlow, 0.90, 0.0);
    this.createStripMaterial('paint_store_burgundy', drawStoreBurgundyStrip, drawStoreBurgundyStripGlow, 0.92, 0.0);
    this.createStripMaterial('paint_store_teal', drawStoreTealStrip, drawStoreTealStripGlow, 0.90, 0.0);
    this.createStripMaterial('paint_store_concrete', drawStoreConcreteStrip, drawStoreConcreteStripGlow, 0.92, 0.0);
    this.createStripMaterial('paint_lobby', drawLobbyStrip, drawLobbyStripGlow, 0.50, 0.2);
    this.createStripMaterial('paint_dock', drawDockStrip, drawDockStripGlow, 0.88, 0.1);
    this.ctx.mat['paint_store'] = this.ctx.mat['paint_store_yellow'];
    this.ctx.mat['paint_store_alt'] = this.ctx.mat['paint_store_stone'];
  }

  private canvasTexture(canvas: HTMLCanvasElement, repeat: boolean, srgb: boolean): THREE.CanvasTexture {
    return canvasTexture(this.ctx.renderer(), canvas, repeat, srgb);
  }

  /**
   * Atlas em grade de linhas (shelf) com tiles de tamanho VARIÁVEL: cada tile mede o que a grade
   * métrica pede (`cols * BAY_PX` por `rows * FLOOR_PX`), então nenhum tile sai esticado e a
   * densidade é a mesma em todos (`BAY_PX / 3,2 m`; 35 px/m hoje). A tira vertical de células
   * quadradas de 128 px que existia antes dava 9 px/m e, com 57 tiles, passava de 8192 px de altura.
   * Constrói layout de prateleiras (shelf) para os tiles do atlas, garantindo UV normalizado idêntico
   * para difusa, glow e roughness.
   */
  private atlasLayout(sizes: readonly (readonly [number, number])[]): AtlasLayout {
    const pad = ATLAS_PAD;
    const maxW = ATLAS_MAX_W;
    const tw = (i: number) => sizes[i][0];
    const th = (i: number) => sizes[i][1];
    // Estante em ordem decrescente de altura: prateleira com células de altura parecida evita
    // o vão morto acima das baixas (o desperdício caiu de ~60% para ~15% do canvas).
    const order = sizes.map((_, i) => i).sort((a, b) => th(b) - th(a));
    const x: number[] = new Array<number>(sizes.length);
    const y: number[] = new Array<number>(sizes.length);
    const size: [number, number][] = new Array<[number, number]>(sizes.length);
    let cx = pad, cy = pad, rowH = 0, w = pad;
    for (const i of order) {
      while (cx + tw(i) + pad > maxW && cx > pad) { cx = pad; cy += rowH + pad; rowH = 0; }
      x[i] = cx; y[i] = cy; size[i] = [tw(i), th(i)];
      cx += tw(i) + pad;
      w = Math.max(w, cx);
      rowH = Math.max(rowH, th(i));
    }
    const h = cy + rowH + pad;
    const rect: [number, number, number, number][] = x.map((xi, i) =>
      [xi / w, 1 - (y[i] + size[i][1]) / h, size[i][0] / w, size[i][1] / h]);
    return { w, h, pad, x, y, size, rect };
  }

  /**
   * Constrói (e guarda o layout de) um atlas de fachada: difusa, glow e roughness na grade métrica
   * compartilhando rigorosamente o mesmo layout e UV rect normalizado para os mapas do material PBR.
   */
  private buildFacadeAtlas(): { diffuse: HTMLCanvasElement; glow: HTMLCanvasElement; rough: HTMLCanvasElement; normal: HTMLCanvasElement } {
    const sizes = FACADE_ATLAS_CELLS.map((t) => facadeTileSize(t));
    const layout = this.atlasLayout(sizes);
    this.atlas['facade'] = layout;
    this.atlas['facadeGlow'] = layout;
    this.atlas['facadeRoughness'] = layout;
    const diffuse = this.makeCityAtlasCanvas(layout, (ctx, i, w, h) => FACADE_ATLAS_CELLS[i].draw(ctx, w, h));
    const glow = this.makeCityAtlasCanvas(layout, (ctx, i, w, h) => FACADE_ATLAS_CELLS[i].glow(ctx, w, h));
    const rough = this.makeCityAtlasCanvas(layout, (ctx, i, w, h) => FACADE_ATLAS_CELLS[i].rough(ctx, w, h), ATLAS_MASK_SCALE);
    const normal = normalFromCanvas(diffuse, 2.4, ATLAS_MASK_SCALE);
    return { diffuse, glow, rough, normal };
  }

  private makeCityAtlasCanvas(layout: AtlasLayout, draw: (ctx: CanvasRenderingContext2D, i: number, w: number, h: number) => void,
    scale = 1): HTMLCanvasElement {
    const pad = layout.pad;
    const atlas = makeCanvas(Math.round(layout.w * scale), Math.round(layout.h * scale));
    const ctx = atlas.getContext('2d')!;
    if (scale !== 1) ctx.scale(atlas.width / layout.w, atlas.height / layout.h);
    const tiles = new Map<string, CanvasRenderingContext2D>();
    for (let i = 0; i < layout.size.length; i++) {
      const [tw, th] = layout.size[i];
      const key = `${tw}x${th}`;
      let octx = tiles.get(key);
      if (!octx) {
        octx = makeCanvas(tw, th).getContext('2d')!;
        tiles.set(key, octx);
      }
      octx.save();
      octx.clearRect(0, 0, tw, th);
      octx.beginPath();
      draw(octx, i, tw, th);
      octx.restore();
      const one = octx.canvas;
      const x0 = layout.x[i], y0 = layout.y[i];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx !== 0 || dy !== 0) ctx.drawImage(one, x0 + dx * pad, y0 + dy * pad);
        }
      }
      ctx.drawImage(one, x0, y0);
    }
    return atlas;
  }

  buildAtlas(): void {
    const T = ATLAS_TILE_PLAIN;
    const facade = this.buildFacadeAtlas();
    this.ctx.tex['facadeAtlas'] = atlasTexture(facade.diffuse, true);
    this.ctx.tex['facadeGlowAtlas'] = atlasTexture(facade.glow, true);
    this.ctx.tex['facadeRoughnessAtlas'] = atlasTexture(facade.rough, false);
    this.ctx.tex['facadeNormalAtlas'] = atlasTexture(facade.normal, false);
    const roofLayout = this.atlasLayout(Array.from({ length: 16 }, () => [T, T] as [number, number]));
    this.atlas['roof'] = roofLayout;
    this.ctx.tex['roofAtlas'] = atlasTexture(this.makeCityAtlasCanvas(roofLayout, (ctx, i) => {
      if (i >= 14) drawRoofGravel(ctx, T, T, 4000 + (i - 14) * 977);
      else if (i >= 12) drawRoofGreen(ctx, T, T, 4000 + (i - 12) * 977);
      else if (i >= 10) drawRoofMetal(ctx, T, T, 4000 + (i - 10) * 977);
      else if (i >= 8) drawRoofTile(ctx, T, T, 4000 + (i - 8) * 977);
      else drawRoof(ctx, T, T, this.FACADE_PALETTE[i], 2000 + i * 977);
    }), true);
    const groundLayout = this.atlasLayout(Array.from({ length: 4 }, () => [T, T] as [number, number]));
    this.atlas['ground'] = groundLayout;
    this.ctx.tex['groundAtlas'] = atlasTexture(this.makeCityAtlasCanvas(groundLayout, (ctx, i) => {
      if (i === 0) drawSidewalkTile(ctx, T);
      else if (i === 1) drawGrassTile(ctx, T);
      else drawApronTile(ctx, T);
    }), true);
  }
}
