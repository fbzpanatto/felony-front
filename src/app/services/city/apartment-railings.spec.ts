import * as THREE from 'three';
import { balconyPanel, FLOOR_H } from './building-kit';
import { apartmentRailings } from './apartment-railings';

describe('apartment balconies', () => {
  it('keeps cached slabs thin and guardrails open', () => {
    for (const continuous of [true, false]) {
      const slab = balconyPanel(5, 4, continuous);
      expect(balconyPanel(5, 4, continuous)).toBe(slab);
      const rail = apartmentRailings(5, 4, continuous);
      expect(apartmentRailings(5, 4, continuous)).toBe(rail);
      expect(rail.index).not.toBeNull();
      for (const attribute of Object.values(rail.attributes)) expect(Array.from(attribute.array).every(Number.isFinite)).toBeTrue();
      const positions = slab.getAttribute('position');
      const firstFloor = Array.from({ length: positions.count }, (_, i) => positions.getY(i) * FLOOR_H * 4).filter(y => y < 1);
      expect(Math.max(...firstFloor) - Math.min(...firstFloor)).toBeCloseTo(0.14, 5);
    }
    const geometry = apartmentRailings(5, 4, true);
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.scale.set(18, FLOOR_H * 4, 1);
    mesh.updateMatrixWorld();
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 0.6, 2), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(mesh).length).toBe(0);
    ray.set(new THREE.Vector3(0, 1.16, 2), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(mesh).length).toBeGreaterThan(0);
    material.dispose();
  });
});
