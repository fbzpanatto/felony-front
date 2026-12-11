import * as THREE from 'three';
import { SideDecalPair } from './types';
import { drawBopeEmblem, drawPmerjEmblem, drawPmespEmblem } from './emblems';

export function generateBopeTextures(): SideDecalPair {
    const createSideDecal = (isRight: boolean) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 512;
      const ctx = canvas.getContext('2d')!;

      ctx.clearRect(0, 0, 1024, 512);

      const mapX = (x: number) => isRight ? 1024 - x : x;

      // 1. Emblema BOPE (Faca na Caveira) no Centro da lateral
      drawBopeEmblem(ctx, mapX(460), 220, 1.45);

      // 2. Subtítulo "OPERAÇÕES ESPECIAIS" na Saia Inferior
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 46px "Arial Black", Impact, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('OPERAÇÕES ESPECIAIS', mapX(460), 440);

      // 3. Identificação "BOPE 06" no Painel Traseiro
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 58px "Arial Black", Impact, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('BOPE 06', mapX(830), 220);

      const tex = new THREE.CanvasTexture(canvas);
      tex.anisotropy = 16;
      tex.colorSpace = THREE.SRGBColorSpace;

      return new THREE.MeshStandardMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.05,
        roughness: 0.5,
        metalness: 0.1,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4
      });
    };

    const bopeMatL = createSideDecal(false);
    const bopeMatR = createSideDecal(true);
    return { L: bopeMatL, R: bopeMatR };
  }
