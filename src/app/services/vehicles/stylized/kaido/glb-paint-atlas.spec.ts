import { packPaintAtlas } from './glb-paint-atlas';

describe('GLB paint atlas', () => {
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
