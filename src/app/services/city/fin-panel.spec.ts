import * as THREE from 'three';
import { finPanel } from './building-kit';

describe('facade fins', () => {
  it('leaves corners clear while keeping projecting fins between windows', () => {
    expect(finPanel(1, 0.09)).toBeNull();
    for (const bays of [2, 4, 7]) {
      const geometry = finPanel(bays, 0.09)!;
      expect(finPanel(bays, 0.09)).toBe(geometry);
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
      const ray = new THREE.Raycaster();
      const hit = (x: number): number => {
        ray.set(new THREE.Vector3(x, 0.5, 1), new THREE.Vector3(0, 0, -1));
        return ray.intersectObject(mesh).length;
      };
      expect(hit(-0.5 + 0.02 / bays)).toBe(0);
      expect(hit(0.5 - 0.02 / bays)).toBe(0);
      expect(hit(-0.5 + 1 / bays)).toBeGreaterThan(0);
      mesh.material.dispose();
    }
  });
});
