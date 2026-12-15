import * as THREE from 'three';
import { ART_STYLE } from '../../../src/app/models/art-style';
import { FACADE_PALETTE } from './palette';
import {
  drawRoof, drawRoofGravel, drawRoofGreen, drawRoofMetal,
  drawRoofTile,
} from './roof-painters';
import {
  FACADE_ATLAS_CELLS, FACADE_TILE_CELL, facadeTileSize,
  drawStoreYellowStrip, drawStoreYellowStripGlow,
  drawStoreBrickStrip, drawStoreBrickStripGlow, drawStoreStoneStrip, drawStoreStoneStripGlow,
  drawStoreBurgundyStrip, drawStoreBurgundyStripGlow, drawStoreTealStrip, drawStoreTealStripGlow,
  drawStoreConcreteStrip, drawStoreConcreteStripGlow, drawLobbyStrip, drawLobbyStripGlow,
  drawDockStrip, drawDockStripGlow,
} from './facades';
import { makeCanvas, canvasTexture, atlasTexture } from '../../../src/app/services/graphics/canvas-texture';

import { normalFromCanvas } from '../../../src/app/services/graphics/normal-map-canvas';
import { ATLAS_TILE_PLAIN, GroundAtlasBuilder } from '../../../src/app/services/graphics/ground-atlas';

/** Rugosidade e normal map: metade da difusa, com o mesmo rect normalizado. */
const ATLAS_MASK_SCALE = 0.5;

export class FacadeAtlasBuilder extends GroundAtlasBuilder {
  private readonly FACADE_PALETTE = FACADE_PALETTE;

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
   * Constrói (e guarda o layout de) um atlas de fachada: difusa, glow e roughness na grade métrica
   * compartilhando rigorosamente o mesmo layout e UV rect normalizado para os mapas do material PBR.
   */
  private buildFacadeAtlas(): { diffuse: HTMLCanvasElement; glow: HTMLCanvasElement; rough: HTMLCanvasElement; normal: HTMLCanvasElement } {
    const sizes = FACADE_ATLAS_CELLS.map((t) => facadeTileSize(t));
    const layout = { ...this.atlasLayout(sizes), cells: FACADE_TILE_CELL };
    this.atlas['facade'] = layout;
    this.atlas['facadeGlow'] = layout;
    this.atlas['facadeRoughness'] = layout;
    const diffuse = this.makeCityAtlasCanvas(layout, (ctx, i, w, h) => FACADE_ATLAS_CELLS[i].draw(ctx, w, h));
    const glow = this.makeCityAtlasCanvas(layout, (ctx, i, w, h) => FACADE_ATLAS_CELLS[i].glow(ctx, w, h));
    const rough = this.makeCityAtlasCanvas(layout, (ctx, i, w, h) => FACADE_ATLAS_CELLS[i].rough(ctx, w, h), ATLAS_MASK_SCALE);
    const normal = normalFromCanvas(diffuse, 2.4, ATLAS_MASK_SCALE);
    return { diffuse, glow, rough, normal };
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
    this.buildGroundAtlas();
  }
}
