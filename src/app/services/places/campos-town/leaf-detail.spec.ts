import { CanvasTexture, SRGBColorSpace } from 'three';
import { detailFoliage } from './leaf-detail';

describe('Near tree detail', () => {
  it('adds repeatable variation without changing the texture layout or color space', () => {
    const base = document.createElement('canvas');
    base.width = 64;
    base.height = 32;
    const ctx = base.getContext('2d')!;
    ctx.fillStyle = '#557344';
    ctx.fillRect(0, 0, 64, 32);
    const sample = () => {
      const texture = new CanvasTexture(base);
      texture.colorSpace = SRGBColorSpace;
      texture.flipY = false;
      detailFoliage(texture, 'araucaria');
      const image = texture.image as HTMLCanvasElement;
      expect([image.width, image.height]).toEqual([64, 32]);
      expect(texture.flipY).toBeFalse();
      expect(texture.colorSpace).toBe(SRGBColorSpace);
      texture.dispose();
      return image.getContext('2d')!.getImageData(0, 0, 64, 32).data.filter((_, i) => i % 4 === 1);
    };
    const greens = sample();
    expect(new Set(greens).size).toBeGreaterThan(10);
    expect(greens).toEqual(sample());
  });
});
