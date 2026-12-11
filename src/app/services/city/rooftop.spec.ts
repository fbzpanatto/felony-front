import * as THREE from 'three';
import { tankGeo } from './building-kit';
import { buildUnit, GROUND_H, FLOOR_H } from './shophouse';
import { AMERICAN } from './styles/american';
import { EUROPEAN } from './styles/european';
import { JAPANESE } from './styles/japanese';
import { LATIN } from './styles/latin';
import { RooftopLayout } from './rooftop-layout';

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
