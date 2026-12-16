import * as THREE from 'three';
import { Vehicle } from '../../models/vehicle';
import { cycleNeon, updateNeon } from './neon';

describe('Road-projected neon', () => {
  it('keeps the glow above a pavement step between samples', () => {
    const car = new Vehicle('player', 'delta', 0x20aaff);
    car.mesh = new THREE.Group();
    cycleNeon(car);
    updateNeon(car, 1 / 60, (x,z) => ({ y: Math.abs(z) < .5 ? .18 : 0, grass: false }));
    const pos = (car.mesh.children[0] as THREE.Mesh).geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getX(i)) < .01 && Math.abs(pos.getZ(i)) < .8) expect(pos.getY(i)).toBeGreaterThan(.18);
    }
  });

  it('follows both slopes at the rendered pose without applying pitch twice', () => {
    const car = new Vehicle('player', 'bavarian', 0x20aaff);
    car.mesh = new THREE.Group();
    const surface = (x: number, z: number) => ({ y: 960 + .17 * x - .11 * z, grass: false });
    cycleNeon(car);
    const glow = car.mesh.children[0] as THREE.Mesh;
    const pos = glow.geometry.getAttribute('position');
    const point = new THREE.Vector3();
    for (const yaw of [0, .7, -2, Math.PI]) {
      car.mesh.position.set(2, 960.3, 1);
      car.mesh.rotation.set(.12, yaw, 0, 'YXZ');
      updateNeon(car, 1 / 60, surface);
      glow.updateWorldMatrix(true, false);
      for (let i = 0; i < pos.count; i++) {
        point.fromBufferAttribute(pos, i).applyMatrix4(glow.matrixWorld);
        expect(point.y - surface(point.x, point.z).y).toBeCloseTo(.035, 5);
      }
    }
    cycleNeon(car);
    cycleNeon(car);
    expect(glow.visible).toBeFalse();
  });
});
