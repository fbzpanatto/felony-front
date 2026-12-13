import * as THREE from 'three';
import { gableEnds, gablePrism, gableRoof, hipRoof, shedRoof, tankGeo } from './building-kit';
import { buildUnit, GROUND_H, FLOOR_H } from './shophouse';
import { AMERICAN } from './styles/american';
import { EUROPEAN } from './styles/european';
import { JAPANESE } from './styles/japanese';
import { LATIN } from './styles/latin';
import { RooftopLayout } from './rooftop-layout';

describe('pitched roofs', () => {
  it('keeps a single cornice below the palazzo roof on open and shared lots', () => {
    for (const open of [true, false]) {
      const tops: number[] = [];
      const deck = GROUND_H + 2 * FLOOR_H;
      let eave = 0;
      buildUnit({
        box: (_key, _x, y, _z, _w, height) => {
          if (y + height / 2 > deck + 0.001) tops.push(y + height / 2);
        },
        geo: (_key, geometry, _x, y) => {
          if (geometry === hipRoof(0.4)) eave = y;
        },
      }, { type: 'palazzo', floors: 3, rect: { x: 0, z: 0, sx: 14, sz: 18 } }, true, 1, 21, open, open, open, EUROPEAN);
      expect(eave).toBeGreaterThan(deck);
      expect(tops.length).toBe(1);
      expect(tops[0]).toBeCloseTo(eave, 5);
    }
  });

  it('retains both outward gable ends and reserves sloping masonry for exposed pediments', () => {
    const ends = gableEnds();
    expect(ends.getIndex()!.count).toBe(6);
    expect(gablePrism().getIndex()!.count).toBe(18);
    for (let i = 0; i < 6; i++) {
      const x = ends.getAttribute('position').getX(i);
      expect(ends.getAttribute('normal').getX(i)).toBe(2 * x);
    }
  });

  it('keeps each slope continuous without tile steps or collapsed triangles', () => {
    for (const [roof, triangles] of [[shedRoof(), 12], [gableRoof(), 20], [hipRoof(0.3), 14], [hipRoof(0), 12]] as const) {
      const index = roof.getIndex()!;
      const position = roof.getAttribute('position');
      const point = (i: number) => new THREE.Vector3().fromBufferAttribute(position, index.getX(i));
      expect(index.count).toBe(triangles * 3);
      for (let i = 0; i < index.count; i += 3) {
        const face = new THREE.Triangle(point(i), point(i + 1), point(i + 2));
        expect(face.getArea()).toBeGreaterThan(0);
        if (face.getNormal(new THREE.Vector3()).y <= 0) continue;
        const heights = [face.a.y, face.b.y, face.c.y];
        expect(Math.min(...heights)).toBeLessThan(0.1);
        expect(Math.max(...heights)).toBeGreaterThanOrEqual(1);
      }
    }
  });
});

describe('rooftop equipment', () => {
  it('reserves space, respects roof edges and skips equipment that cannot fit', () => {
    const roof = new RooftopLayout(8, 10);
    roof.reserve(0, 0, 3, 3, 10, 2);
    const spot = roof.place(0, 0, 2, 2, 10, 3);
    expect(spot).not.toBeNull();
    expect(Math.abs(spot![0]) >= 2.75 || Math.abs(spot![1]) >= 2.75).toBeTrue();
    expect(Math.abs(spot![0]) + 1).toBeLessThanOrEqual(4 - 1.05);
    expect(Math.abs(spot![1]) + 1).toBeLessThanOrEqual(5 - 1.05);
    expect(roof.place(0, 0, 8, 8, 10, 2)).toBeNull();
    expect(roof.place(0, 0, 2, 2, 12, 2)).toEqual([0, 0]);
    const rebuilt = new RooftopLayout(8, 10);
    rebuilt.reserve(0, 0, 3, 3, 10, 2);
    expect(rebuilt.place(0, 0, 2, 2, 10, 3)).toEqual(spot);
  });

  it('keeps tanks clear of machine rooms and other roof equipment across narrow and wide buildings', () => {
    const overlap = new THREE.Box3();
    for (const style of [AMERICAN, EUROPEAN, JAPANESE, LATIN]) {
      for (const type of ['shop', 'pencil', 'apartment', 'hotel', 'walkup', 'modernist'] as const) {
        for (let seed = 0; seed < 48; seed++) {
          const parts: { key: string; tank: boolean; bounds: THREE.Box3 }[] = [];
          const deck = GROUND_H + 3 * FLOOR_H;
          buildUnit({
            box: (key, x, y, z, sx, sy, sz) => {
              if (y + sy / 2 < deck + 0.2 || sy < 0.3) return;
              parts.push({ key, tank: false, bounds: new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, y, z), new THREE.Vector3(sx, sy, sz)) });
            },
            geo: (key, g, x, y, z, sx, sy, sz, ry) => {
              if (y < deck || key === 'tankFittings') return;
              g.computeBoundingBox();
              const matrix = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, ry), new THREE.Vector3(sx, sy, sz));
              const bounds = g.boundingBox!.clone().applyMatrix4(matrix);
              if (bounds.max.y < deck + 0.3 || bounds.max.y - bounds.min.y < 0.3) return;
              parts.push({ key, tank: g === tankGeo(), bounds });
            },
          }, { type, floors: 4, rect: { x: 0, z: 0, sx: seed % 2 ? 18 : 8, sz: 12 } }, seed % 3 === 0, seed % 2 ? 1 : -1, seed, true, true, true, style);
          for (const tank of parts.filter(part => part.tank)) {
            for (const other of parts) {
              if (tank === other) continue;
              overlap.copy(tank.bounds).intersect(other.bounds);
              const size = overlap.getSize(new THREE.Vector3());
              expect(Math.min(size.x, size.y, size.z)).withContext(`${style.key}/${type}/${seed}: tank and ${other.key}`).toBeLessThan(0.02);
            }
          }
        }
      }
    }
  });
});
