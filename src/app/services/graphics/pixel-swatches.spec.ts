import { PixelSwatches, SWATCH_COUNT } from './pixel-swatches';

describe('Pixel swatches', () => {
  it('keeps one fixed palette per time of day and cools it at night', () => {
    const swatches = new PixelSwatches();
    swatches.update(0);
    expect(swatches.colors.length).toBe(SWATCH_COUNT);
    const day = swatches.colors.map(c => c.clone());
    const white = swatches.lab[8].x;
    swatches.update(1);
    const night = swatches.colors;
    expect(night.every(c => c.x >= 0 && c.x <= 1 && c.z >= 0 && c.z <= 1)).toBeTrue();
    expect(night[13].x).toBeLessThan(day[13].x);
    expect(night[13].z).toBeGreaterThanOrEqual(day[13].z);
    expect(white).toBeGreaterThan(.9);
  });
});
