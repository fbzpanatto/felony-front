import * as THREE from 'three';
import { benchGeometry } from './bench-geometry';
import { bench, GROUND } from './squares';
import { Lot } from './lot';
import type { Buckets } from './buckets';
import { LAYER } from './geometry';

describe('procedural bench', () => {
  it('rejects coincident and partially overlapping candidates before adding geometry or collision', () => {
    const lot = new Lot(0, 0, 20, 20, [0, 0], 4, false, false);
    const geo = jasmine.createSpy('geo');
    const solid = jasmine.createSpy('solid');
    const bk = { in: (_l: number, fn: () => void) => fn(), geo, solid, seats: [] } as unknown as Buckets;
    const frame = { cx: 0, cz: 0, alongX: true };
    bench(bk, lot, frame, 3, 3, 1);
    bench(bk, lot, frame, 3, 3, -1);
    bench(bk, lot, frame, 3.8, 3.1, 1);
    bench(bk, lot, { ...frame, alongX: false }, 3, 3, 1);
    expect(geo).toHaveBeenCalledTimes(3);
    expect(solid).toHaveBeenCalledTimes(1);
    expect(lot.taken.length).toBe(1);
    bench(bk, lot, frame, -3, -3, -1);
    expect(geo).toHaveBeenCalledTimes(6);
    expect(solid).toHaveBeenCalledTimes(2);
    expect(lot.taken.length).toBe(2);
  });

  it('shares geometry and stays within its obstacle and triangle budget', () => {
    const parts = benchGeometry();
    const again = benchGeometry();
    const bounds = new THREE.Box3();
    let tris = 0;
    parts.forEach((p, i) => {
      expect(p.geo).toBe(again[i].geo);
      p.geo.computeBoundingBox();
      bounds.union(p.geo.boundingBox!);
      tris += p.geo.index!.count / 3;
    });
    expect(tris).toBeLessThanOrEqual(750);
    expect(bounds.min.y).toBeCloseTo(0);
    expect(bounds.max.y).toBeGreaterThan(0.9);
    expect(bounds.max.y).toBeLessThan(1);
    expect(bounds.max.x - bounds.min.x).toBeCloseTo(1.8);
    expect(bounds.max.z - bounds.min.z).toBeLessThanOrEqual(0.6);
    expect(bounds.min.z).toBeGreaterThanOrEqual(-0.3);
    expect(bounds.max.z).toBeLessThanOrEqual(0.3);
  });

  for (const alongX of [true, false]) for (const toward of [-1, 1]) {
    it(`keeps facing and furniture collision for alongX=${alongX}, toward=${toward}`, () => {
      const lot = new Lot(0, 0, 20, 20, [0, 0], 4, false, false);
      const placed: { y: number; ry: number; layer: number }[] = [];
      const solid = jasmine.createSpy('solid');
      let layer = -1;
      const bk = {
        in: (l: number, fn: () => void) => { layer = l; fn(); },
        geo: (_k: string, _g: THREE.BufferGeometry, _x: number, y: number, _z: number, _sx: number, _sy: number, _sz: number, ry: number) => placed.push({ y, ry, layer }),
        solid,
        seats: [],
      } as unknown as Buckets;
      bench(bk, lot, { cx: 3, cz: 5, alongX }, 2, 4, toward);
      expect(placed.length).toBe(3);
      for (const p of placed) {
        expect(p.y).toBe(GROUND);
        expect(p.layer).toBe(LAYER.mobiliario);
        const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), p.ry);
        expect(alongX ? forward.z : forward.x).toBeCloseTo(toward);
      }
      expect(lot.taken.length).toBe(1);
      expect(lot.marks.length).toBe(0);
      const r = lot.taken[0];
      expect(solid).toHaveBeenCalledOnceWith(r.x, r.z, r.sx / 2, r.sz / 2);
    });
  }
});
