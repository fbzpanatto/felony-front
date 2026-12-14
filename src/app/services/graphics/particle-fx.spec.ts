import * as THREE from 'three';
import { ParticleFx } from './particle-fx';
import { tireMarkMaterial } from './tire-mark-material';

describe('drift marks', () => {
  it('places each track above its surface and switches from rubber to soil per wheel', () => {
    const scene = new THREE.Scene();
    const fx = new ParticleFx({ scene: () => scene, geo: { quad: new THREE.PlaneGeometry() }, mat: { tireMark: tireMarkMaterial() } });
    fx.setMarkCount(4);
    spyOn(fx, 'smoke');
    const surface = (x: number) => ({ y: x < 0 ? 0.2 : 0.23, grass: x >= 0 });
    fx.wheelMarks(0, 0, 0, 2, 2, surface);
    fx.wheelMarks(0.2, 1, 0, 2, 2, surface);
    const mesh = scene.children[0] as THREE.InstancedMesh;
    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    for (let i = 0; i < 4; i++) {
      mesh.getMatrixAt(i, matrix);
      mesh.getColorAt(i, color);
      expect(matrix.elements[13]).toBeCloseTo((i % 2 ? 0.23 : 0.2) + 0.045);
      expect(color.getHex()).toBe(i % 2 ? 0x925932 : 0x1b1918);
      expect(matrix.elements[4] / matrix.elements[6]).toBeCloseTo(0.2);
    }
  });

  it('aligns marks and smoke with the slope under each wheel in Campos', () => {
    const scene = new THREE.Scene();
    const fx = new ParticleFx({ scene: () => scene, geo: { quad: new THREE.PlaneGeometry() }, mat: { tireMark: tireMarkMaterial() } });
    fx.setMarkCount(4);
    fx.fxY = 982;
    spyOn(Math, 'random').and.returnValue(.1);
    const smoke = spyOn(fx, 'smoke');
    const surface = (_x: number, z: number) => ({ y: 982 + z*.1, grass: false });
    fx.wheelMarks(0, -45000, 0, 2, 2, (x,z) => surface(x,z+45000));
    fx.wheelMarks(0, -44998, 0, 2, 2, (x,z) => surface(x,z+45000));
    const mesh = scene.children[0] as THREE.InstancedMesh;
    const matrix = new THREE.Matrix4();
    for (let i=0; i<4; i++) {
      mesh.getMatrixAt(i, matrix);
      expect(matrix.elements[13]).toBeCloseTo(982.045 + (i < 2 ? .2 : 0),3);
      expect(matrix.elements[5]/matrix.elements[6]).toBeCloseTo(.1,4);
      expect(smoke.calls.argsFor(i)[3]).toBeCloseTo(982 + (i < 2 ? .3 : .1),3);
    }
  });
});
