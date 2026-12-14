import * as THREE from 'three';
import { makeCanvas, toTex } from './canvas-texture';

export const CONTACT_WIDTH = 1.8;
export const CONTACT_LENGTH = 1.5;

export function vehicleContactTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d')!;
  const pixels = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const z = (2 * y / (size - 1) - 1) * CONTACT_LENGTH;
    for (let x = 0; x < size; x++) {
      const lateral = (2 * x / (size - 1) - 1) * CONTACT_WIDTH;
      const radius = (lateral ** 4 + z ** 4) ** 0.25;
      pixels.data[(y * size + x) * 4 + 3] = 255 * (1 - THREE.MathUtils.smoothstep(radius, 0.68, CONTACT_LENGTH));
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return toTex(canvas);
}
