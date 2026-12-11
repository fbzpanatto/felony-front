import { ImageLoader } from 'three';
import { SEMI_LIVERIES, TRUCK_BRANDS } from '../../../models/vehicle-liveries';
import { SEMI_LOGOS } from './semi-logos';
import { disposeSemiLiveryMaterials, drawSemiLivery, semiLiveryMaterial, truckLiveryMaterial } from './semi';

describe('semi trailer liveries', () => {
  afterEach(disposeSemiLiveryMaterials);

  it('gives every brand a unique id and its own logo', () => {
    const ids = SEMI_LIVERIES.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => !SEMI_LOGOS[id])).toEqual([]);
    expect(Object.keys(SEMI_LOGOS).filter((id) => !ids.includes(id))).toEqual([]);
  });

  it('builds each material once and reuses it', () => {
    const a = semiLiveryMaterial(3);
    expect(semiLiveryMaterial(3 + SEMI_LIVERIES.length)).toBe(a);
    expect(a.map).toBeTruthy();
  });

  it('draws both cargo strips without fetching the album illustration', () => {
    const load = spyOn(ImageLoader.prototype, 'load');
    const brandIndex = SEMI_LIVERIES.findIndex(brand => brand.id === 'iveco');
    const truck = truckLiveryMaterial(TRUCK_BRANDS.indexOf(brandIndex));
    const trailer = semiLiveryMaterial(brandIndex);

    expect(load).not.toHaveBeenCalled();
    for (const [material, width, height] of [[truck, 512, 153], [trailer, 768, 135]] as const) {
      const canvas = material.map!.image as HTMLCanvasElement;
      expect([canvas.width, canvas.height]).toEqual([width, height]);
      const sample = canvas.getContext('2d')!.getImageData(width - 4, height / 2, 1, 1).data;
      expect(Array.from(sample)).toEqual([0, 83, 155, 255]);
    }
  });

  it('fits every full slogan in the wide strip with legible lettering', () => {
    const sizes: number[] = [];
    const lines: string[] = [];
    const { fillText } = CanvasRenderingContext2D.prototype;
    spyOn(CanvasRenderingContext2D.prototype, 'fillText').and.callFake(function (
      this: CanvasRenderingContext2D, text: string, x: number, y: number,
    ) {
      if (y > this.canvas.height * 0.63) {
        sizes.push(Number.parseFloat(this.font.match(/([\d.]+)px/)![1]) / this.canvas.height);
        lines.push(text);
        expect(this.measureText(text).width).toBeLessThan(this.canvas.width - 40);
      }
      fillText.call(this, text, x, y);
    });
    for (const [layout, brands] of [
      [{ w: 512, h: 153 }, TRUCK_BRANDS.map(index => SEMI_LIVERIES[index])],
      [{ w: 768, h: 135 }, SEMI_LIVERIES],
    ] as const) {
      for (const brand of brands) {
        lines.length = 0;
        drawSemiLivery(brand, layout);
        expect(lines.join(' ')).withContext(brand.id).toEqual(brand.slogan);
      }
    }
    expect(Math.min(...sizes)).toBeGreaterThan(0.165);
  });
});
