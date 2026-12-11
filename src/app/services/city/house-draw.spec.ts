import type { Buckets } from './buckets';
import { drawGarage } from './house-draw';
import { Lot } from './lot';

describe('drawGarage', () => {
  it('separates the street-facing wall, door frame, panel and slats', () => {
    for (const onZ of [true, false]) for (const dir of [-1, 1]) {
      const bk = jasmine.createSpyObj<Buckets>('Buckets', ['box', 'in']);
      bk.in.and.callFake((_layer, draw) => draw());
      const lot = new Lot(0, 0, 18, 18, [1, 1], 8, false, false);
      drawGarage(bk, { onZ, dir, vFront: 8, depth: 18, walkU: [], walkV: [] }, lot, 'trim', { u0: -1, u1: 2.4 }, 3, 11);

      const frontFaces = (key: string) => bk.box.calls.allArgs()
        .filter(([material]) => material === key)
        .map(([, x, , z, sx, , sz]) => dir * (onZ ? z : x) + (onZ ? sz : sx) / 2);
      const [wall] = frontFaces('trim');
      const [frame, ...slats] = frontFaces('dark');
      const [panel] = frontFaces('metal');

      expect(frame - wall).toBeGreaterThanOrEqual(0.015);
      expect(panel - frame).toBeGreaterThanOrEqual(0.015);
      expect(slats.length).toBe(4);
      for (const slat of slats) expect(slat - panel).toBeGreaterThanOrEqual(0.015);
    }
  });
});
