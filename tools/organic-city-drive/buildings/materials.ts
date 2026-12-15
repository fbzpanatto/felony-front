import * as THREE from 'three';
import { makeCanvas, toTex, canvasTexture } from '../../../src/app/services/graphics/canvas-texture';
import { loadFacadeSurface } from '../../city-preview/facade-maps';
import { normalFromCanvas } from '../../../src/app/services/graphics/normal-map-canvas';
import {
  drawRoofClayRepeat, drawRoofDeckRepeat, drawRoofDeckWoodRepeat, drawRoofGravelTopRepeat,
  drawRoofSlateRepeat, drawRoofTopRepeat,
} from './roof-repeat-painters';
import type { FacadeAtlasBuilder } from './facade-atlas';

export function buildMaspConcreteTexture(): THREE.CanvasTexture {
  const cvM = makeCanvas(128, 128);
  const ctxM = cvM.getContext('2d')!;
  ctxM.fillStyle = '#a63d33';
  ctxM.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    const v = Math.random();
    ctxM.fillStyle = v > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.075)';
    ctxM.fillRect(Math.random() * 128, Math.random() * 128, 1.5, 1.5);
  }
  for (let i = 0; i < 12; i++) {
    ctxM.fillStyle = 'rgba(0,0,0,0.04)';
    ctxM.fillRect(Math.random() * 128, Math.random() * 128, 6 + Math.random() * 14, 4 + Math.random() * 10);
  }
  ctxM.fillStyle = 'rgba(255,255,255,0.06)';
  ctxM.fillRect(0, 0, 128, 1);
  return toTex(cvM, [3, 3]);
}

export function buildPreviewBuildings(atlas: FacadeAtlasBuilder): void {
  const { ctx } = atlas;
  void loadFacadeSurface(ctx.renderer().capabilities.getMaxAnisotropy());
  const m = ctx.mat;
  m['maspRed'] = new THREE.MeshStandardMaterial({
    map: ctx.tex['maspRedConcrete'],
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.08,
  });
  m['facade'] = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: ctx.tex['facadeAtlas'],
    emissive: 0xffffff,
    emissiveMap: ctx.tex['facadeGlowAtlas'],
    emissiveIntensity: 0.0,
    roughnessMap: ctx.tex['facadeRoughnessAtlas'],
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.10,
    normalMap: ctx.tex['facadeNormalAtlas'],
    normalScale: new THREE.Vector2(0.75, 0.75),
  });
  atlas.buildPaintedFacades();
  m['roof'] = new THREE.MeshStandardMaterial({ map: ctx.tex['roofAtlas'], roughness: 0.9, metalness: 0.0, envMapIntensity: 0.10 });
  // Telhado de casa: textura PRÓPRIA e repetível (o atlas é célula única e esticaria a telha
  // pela água inteira). `uvScale` de quem desenha divide pela metragem da água, então a
  // fiada sai no mesmo tamanho em casa pequena e grande. Uma repetição cobre ROOF_TEX_M.
  const roofPanel = (cv: HTMLCanvasElement, strength: number): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({
    map: canvasTexture(ctx.renderer(), cv, true, true),
    normalMap: canvasTexture(ctx.renderer(), normalFromCanvas(cv, strength, 0.5), true, false),
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.90,
    metalness: 0.0,
    envMapIntensity: 0.10,
  });
  const S_ROOF = 512;
  const cvClay = makeCanvas(S_ROOF, S_ROOF);
  drawRoofClayRepeat(cvClay.getContext('2d')!, S_ROOF, S_ROOF, 7311);
  const cvSlate = makeCanvas(S_ROOF, S_ROOF);
  drawRoofSlateRepeat(cvSlate.getContext('2d')!, S_ROOF, S_ROOF, 9137);
  m['roofClay'] = roofPanel(cvClay, 2.6);
  m['roofSlate'] = roofPanel(cvSlate, 2.2);
  const cvDeck = makeCanvas(S_ROOF, S_ROOF);
  drawRoofDeckRepeat(cvDeck.getContext('2d')!, S_ROOF, S_ROOF, 5519);
  m['roofDeck'] = roofPanel(cvDeck, 1.2);
  const cvDeckWood = makeCanvas(S_ROOF, S_ROOF);
  drawRoofDeckWoodRepeat(cvDeckWood.getContext('2d')!, S_ROOF, S_ROOF, 4423);
  m['roofDeckWood'] = roofPanel(cvDeckWood, 1.4);
  // topo de prédio: manta asfáltica e brita — coberturas de laje, não telha
  const cvTop = makeCanvas(S_ROOF, S_ROOF);
  drawRoofTopRepeat(cvTop.getContext('2d')!, S_ROOF, S_ROOF, 3391);
  m['roofTop'] = roofPanel(cvTop, 1.6);
  const cvGravel = makeCanvas(S_ROOF, S_ROOF);
  drawRoofGravelTopRepeat(cvGravel.getContext('2d')!, S_ROOF, S_ROOF, 8867);
  m['roofGravel'] = roofPanel(cvGravel, 1.5);
}
