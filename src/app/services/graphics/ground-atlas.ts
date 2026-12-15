import type * as THREE from 'three';
import { drawApronTile, drawGrassTile, drawSidewalkTile } from './ground-painters';
import { makeCanvas, atlasTexture } from './canvas-texture';

/** Layout de um atlas: tiles de tamanho variável em grade de linhas + rect uv normalizado de cada tile. */
export interface AtlasLayout {
  readonly w: number;
  readonly h: number;
  readonly pad: number;
  readonly x: readonly number[];
  readonly y: readonly number[];
  readonly size: readonly [number, number][];
  readonly rect: readonly [number, number, number, number][];
  readonly cells?: readonly number[];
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
export const ATLAS_TILE_PLAIN = 128;

export class GroundAtlasBuilder {
  constructor(
    readonly ctx: FacadeAtlasContext,
    readonly atlas: Record<string, AtlasLayout> = {},
    readonly paintedMats: THREE.MeshStandardMaterial[] = [],
  ) {}

  protected atlasLayout(sizes: readonly (readonly [number, number])[]): AtlasLayout {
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

  protected makeCityAtlasCanvas(layout: AtlasLayout, draw: (ctx: CanvasRenderingContext2D, i: number, w: number, h: number) => void,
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

  buildGroundAtlas(): void {
    if (this.atlas['ground']) return;
    const T = ATLAS_TILE_PLAIN;
    const groundLayout = this.atlasLayout(Array.from({ length: 4 }, () => [T, T] as [number, number]));
    this.atlas['ground'] = groundLayout;
    this.ctx.tex['groundAtlas'] = atlasTexture(this.makeCityAtlasCanvas(groundLayout, (ctx, i) => {
      if (i === 0) drawSidewalkTile(ctx, T);
      else if (i === 1) drawGrassTile(ctx, T);
      else drawApronTile(ctx, T);
    }), true);
  }
}
