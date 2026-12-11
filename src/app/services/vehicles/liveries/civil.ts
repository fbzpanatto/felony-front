import * as THREE from 'three';
import { LiveryTextures } from './types';
import { generateBopeTextures } from './police';
import { generateShogunTexture } from './shogun';

export function generateLiveryTextures(): LiveryTextures {
    return {
      tofuDecalMat: generateTofuTexture(),
      shogunDecalMat: generateShogunTexture(),
      busLiveryMats: [],
      bope: generateBopeTextures(),
    };
  }

export function generateTofuTexture(): THREE.MeshStandardMaterial {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const gothic = '"MS Gothic", "Hiragino Sans", "Kozuka Gothic Pro", sans-serif';

    ctx.clearRect(0, 0, 1024, 256);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#111318';
    ctx.textAlign = 'right';
    ctx.font = `bold 118px ${gothic}`;
    ctx.fillText('藤原とうふ店', 760, 128);
    ctx.textAlign = 'left';
    ctx.font = `bold 58px ${gothic}`;
    ctx.fillText('(自家用)', 775, 142);

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 16;
    tex.colorSpace = THREE.SRGBColorSpace;

    return new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.05,
      roughness: 0.4,
      metalness: 0.1,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4
    });
  }

