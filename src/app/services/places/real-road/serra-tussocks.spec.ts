import * as T from 'three';
import { bladeInk } from './serra-blades';
import { paintBlades } from './serra-tussocks';

describe('Illustrated grass', () => {
  it('anchors each tapered blade below the surface and spreads the tips in both horizontal axes', () => {
    for (const level of ['slope', 'near', 'fine'] as const) {
      const geometry = paintBlades(new T.BufferGeometry(), level);
      const points = geometry.getAttribute('position');
      const pigment = geometry.getAttribute('pigment');
      const tips = new T.Box3();
      let roots = 0, leaves = 0;
      for (let i = 0; i < points.count; i++) {
        const t = pigment.getX(i);
        if (!t) {
          expect(points.getY(i)).toBeLessThan(0);
          roots++;
        }
        if (t === 1) {
          tips.expandByPoint(new T.Vector3().fromBufferAttribute(points, i));
          leaves++;
        }
      }
      expect(roots).toBe(2 * leaves);
      expect(tips.min.y).toBeGreaterThan(0);
      expect(tips.max.x - tips.min.x).toBeGreaterThan(.3);
      expect(tips.max.z - tips.min.z).toBeGreaterThan(.3);
      geometry.dispose();
    }
  });

  it('renders near, middle and fine grass in one draw each without a cutout atlas', () => {
    const renderer = new T.WebGLRenderer();
    const shaderError = jasmine.createSpy('shaderError');
    renderer.debug.onShaderError = shaderError;
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(55, 1, .1, 20);
    camera.position.set(0, 3, 2);
    camera.lookAt(0, 0, 0);
    const attr = (...values: number[]) => new T.InstancedBufferAttribute(new Float32Array(values), values.length);
    const near = paintBlades(new T.InstancedBufferGeometry(), 'near');
    near.setAttribute('rootSize', attr(0,0,0,1));
    near.setAttribute('habit', attr(1,0,.5,.3));
    near.setAttribute('soilPoint', attr(0,0,.3,0));
    const hill = paintBlades(new T.InstancedBufferGeometry(), 'slope');
    hill.setAttribute('tuft', attr(0,0,0,1));
    hill.setAttribute('spread', attr(1,0,1,.5));
    hill.setAttribute('grade', attr(.3,0,0,0));
    const fine = paintBlades(new T.BufferGeometry(), 'fine');
    fine.setAttribute('drySoil', attr(0,0,.5,.3));
    fine.setAttribute('drySlope', attr(.3,0));
    const dry = new T.InstancedMesh(fine, bladeInk(), 1);
    scene.add(new T.Mesh(near, bladeInk()), new T.Mesh(hill, bladeInk('hill')), dry);
    try {
      expect(bladeInk('hill').uniforms['plumes']).toBeUndefined();
      renderer.render(scene, camera);
      expect(shaderError).not.toHaveBeenCalled();
      expect(renderer.info.render.calls).toBe(3);
      expect(renderer.getContext().getError()).toBe(0);
    } finally {
      for (const resource of [near, hill, fine, dry, renderer]) resource.dispose();
    }
  });
});
