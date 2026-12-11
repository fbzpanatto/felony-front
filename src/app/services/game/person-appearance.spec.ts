import * as THREE from 'three';
import { buildPersonBodyGeometry } from './person-geometry';
import { personJointGeometry } from './person-rig';

describe('person appearance', () => {
  it('tags cached skin and hair without changing normals or exceeding the per-person budget', () => {
    const triangles = (geometry: THREE.BufferGeometry): number => (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;
    const limbs = ['thigh', 'shin', 'upperArm', 'forearm'] as const;
    const limbTriangles = limbs.reduce((sum, part) => sum + triangles(personJointGeometry(part)) * 2, 2);
    for (let variant = 0; variant < 4; variant++) {
      const geometry = buildPersonBodyGeometry(undefined, undefined, undefined, variant, 'street');
      expect(buildPersonBodyGeometry(undefined, undefined, undefined, variant, 'street')).toBe(geometry);
      const appearance = geometry.getAttribute('personAppearance');
      const regions = new Set<number>();
      for (let i = 0; i < appearance.count; i++) {
        regions.add(appearance.getX(i));
        expect(appearance.getY(i)).toBe(4);
        expect(appearance.getZ(i)).toBe(variant);
      }
      expect([...regions].sort()).toEqual([0, 1, 2]);
      expect(appearance.count).toBe(geometry.getAttribute('normal').count);
      expect(Array.from(geometry.getAttribute('normal').array).every(Number.isFinite)).toBeTrue();
      expect(triangles(geometry) + limbTriangles).toBeLessThanOrEqual(1500);
    }
    const hand = personJointGeometry('forearm').getAttribute('personAppearance');
    expect(Array.from({ length: hand.count }, (_, i) => hand.getX(i))).toContain(1);
    expect(hand.getY(0)).toBe(1);
    expect(hand.getZ(0)).toBe(0);
  });
});
