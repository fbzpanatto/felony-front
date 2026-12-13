import * as THREE from 'three';
import { factoryTint, packPaintAtlas } from './glb-paint-atlas';
import { paintMaterial, PICKUP_GLB } from './glb';

describe('GLB paint atlas', () => {
  it('keeps the reference colour from fully covered paint, ignoring trim', () => {
    const pixels = Uint8ClampedArray.of(33, 95, 203, 255, 255, 0, 0, 255);
    const weights = Uint8ClampedArray.of(255, 0, 0, 255, 0, 0, 0, 255);
    const tint = factoryTint(pixels, weights)!;
    const source = new THREE.Color(0x215fcb);
    expect(tint.g / tint.b).toBeCloseTo(source.g / source.b, 5);
    expect(tint.r + tint.g + tint.b).toBeCloseTo(1, 5);
    expect(factoryTint(pixels, weights.fill(0))).toBeNull();
  });

  it('exposes the same atlas to the GPU preloader for different colours', () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const source = new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(canvas) });
    const mask = new THREE.DataTexture(Uint8Array.of(255), 1, 1, THREE.RedFormat);
    const a = paintMaterial(source, mask, PICKUP_GLB, 0xc02a2a);
    const b = paintMaterial(source, mask, PICKUP_GLB, 0x1a1d22);
    expect(a.map).toBeInstanceOf(THREE.DataTexture);
    expect(a.map).toBe(b.map);
    expect(a.map).not.toBe(source.map);
  });

  it('keeps the lens colour and separates all of the original paint pigment before sampling', () => {
    const lensAndPaint = Uint8ClampedArray.of(220, 210, 205, 255, 255, 0, 0, 255);
    const weights = Uint8ClampedArray.of(0, 0, 0, 255, 255, 255, 255, 255);

    expect([...packPaintAtlas(lensAndPaint, weights)]).toEqual([220, 210, 205, 0, 0, 0, 0, 85]);
  });

  it('partitions a blend texel in linear light', () => {
    const paint = Uint8ClampedArray.of(255, 255, 255, 255);
    const mask = Uint8ClampedArray.of(128, 128, 128, 255);

    expect([...packPaintAtlas(paint, mask)]).toEqual([187, 187, 187, 128]);
  });
});
