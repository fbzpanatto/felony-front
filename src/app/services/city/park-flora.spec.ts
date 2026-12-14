import * as THREE from 'three';
import { bedRows, lilyGeo, parterreGeo, reedGeo } from './park-flora';
import { PILOT_CROWN, pilotTree } from './pilot-flora';
import { CYPRESS } from './flora';
import { distanceModel } from './building-lod';

describe('Vegetation geometry', () => {
  it('reuses the same indexed plant buffers', () => {
    for (const draw of [lilyGeo, parterreGeo, reedGeo, () => bedRows(3, true), () => bedRows(3, false)]) {
      expect(draw()).toBe(draw());
      expect(draw().index).toBeTruthy();
    }
  });

  it('keeps separate lily pads on one water surface', () => {
    const pos = lilyGeo().getAttribute('position');
    const pads: THREE.Sphere[] = [];
    for (let i = 0; i < pos.count; i += 9) {
      const center = new THREE.Vector3().fromBufferAttribute(pos, i);
      const edge = new THREE.Vector3().fromBufferAttribute(pos, i + 1);
      const pad = new THREE.Sphere(center, center.distanceTo(edge));
      expect(pads.some(other => pad.intersectsSphere(other))).toBeFalse();
      pads.push(pad);
    }
  });

  it('avoids parallel leaf cards between clusters in both distance models', () => {
    for (const model of [PILOT_CROWN, distanceModel(PILOT_CROWN)!]) {
      const normals: THREE.Vector3[] = [];
      const pos = model.getAttribute('position');
      let closest = 0;
      pilotTree({
        in: (_, draw) => draw(), quad: () => {},
        geo: (_, geo, x, y, z, sx, sy, sz, yaw = 0) => {
          if (geo !== PILOT_CROWN) return;
          const matrix = new THREE.Matrix4().makeRotationY(yaw).scale(new THREE.Vector3(sx, sy, sz)).setPosition(x, y, z);
          for (let i = 0; i < pos.count; i += 4) {
            const [a, b, c] = [0, 1, 2].map(j => new THREE.Vector3().fromBufferAttribute(pos, i + j).applyMatrix4(matrix));
            const normal = THREE.Triangle.getNormal(a, b, c, new THREE.Vector3());
            for (const other of normals) closest = Math.max(closest, Math.abs(normal.dot(other)));
            normals.push(normal);
          }
        },
      }, CYPRESS, 29, 0.2, 1, 1.6, 1.65, 3.3, 29 * 0.37);
      expect(normals.length).toBeGreaterThan(pos.count / 4);
      expect(closest).toBeLessThan(0.9998);
    }
  });
});
