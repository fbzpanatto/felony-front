import * as THREE from 'three';
import { SIDEWALK_H, SIDEWALK_PAINT_Y } from '../../models/city-levels';
import { Placer } from './building-kit';
import { houseBody } from './house-body';
import { ENTRY_RISE, houseEntry } from './house-entry';
import { CITY_STYLES } from './styles/catalog';

describe('House entrance', () => {
  it('keeps the projecting plinth above paving and paint but below the sill', () => {
    const rect = { x: 0, z: 0, sx: 12, sz: 14 };
    for (const style of CITY_STYLES) for (const type of style.houseTypes) {
      const tops: number[] = [];
      houseBody({
        geo: () => {},
        box: (_, x, y, z, sx, sy, sz) => {
          if (x === 0 && z === 0 && sx > rect.sx && sz > rect.sz && y === sy / 2) tops.push(y + sy / 2);
        },
      }, { rect, type, floors: 2, onZ: true, dir: 1, seed: 9, style });
      expect(tops.length).withContext(type).toBe(1);
      expect(tops[0]).toBeGreaterThan(SIDEWALK_PAINT_Y);
      expect(tops[0]).toBeLessThan(SIDEWALK_H + ENTRY_RISE);
    }
  });

  it('keeps the sill above the lot, flush with the door and clear of the porch', () => {
    for (const style of CITY_STYLES) for (const porch of [false, true]) {
      const shapes: THREE.BufferGeometry[] = [];
      const p = new Placer({ box: () => {}, geo: (_, geo) => shapes.push(geo) },
        { x: 0, z: 0, sx: 10, sz: 9 }, true, 1, 5);
      houseEntry(p, 0, SIDEWALK_H, 4.5, 1.6, 3, 'wall', 'trim', style.key, porch);
      const [, frame, door] = shapes;
      const positions = frame.getAttribute('position'), normals = frame.getAttribute('normal');
      const top = Array.from({ length: positions.count }, (_, i) => i).filter(i => normals.getY(i) > 0.99 && positions.getY(i) < 1);
      expect(top.length).toBe(4);
      door.computeBoundingBox();
      for (const i of top) {
        expect(SIDEWALK_H + positions.getY(i)).toBeGreaterThan(SIDEWALK_PAINT_Y);
        expect(positions.getY(i)).toBeCloseTo(ENTRY_RISE, 6);
        expect(positions.getY(i)).toBeCloseTo(door.boundingBox!.min.y, 6);
      }
      const front = Math.max(...top.map(i => positions.getZ(i)));
      if (porch) expect(front).toBe(0);
      else expect(front).toBeGreaterThan(0);
    }
  });
});
