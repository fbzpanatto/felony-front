import * as T from 'three';
import { pixelCoat } from '../../graphics/pixel-coat';
import { pilotNightUniforms } from '../../graphics/pilot-night';
import { nearFoliage } from './forest-material';

describe('Campos Pixel Art vegetation', () => {
  it('separates foliage families and preserves bark, rocks and the classic renderer', () => {
    const renderer = new T.WebGLRenderer();
    renderer.setSize(4, 4);
    const gl = renderer.getContext();
    const scene = new T.Scene().add(new T.AmbientLight(0xffffff, Math.PI));
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, .1, 100);
    camera.position.z = 4;
    const geometry = new T.PlaneGeometry(2, 2);
    const materials = Array.from({ length: 7 }, (_, model) => {
      const material = new T.MeshStandardMaterial({ color: 0x316930 });
      nearFoliage(material, model);
      return material;
    });
    const tree = new T.InstancedMesh(geometry, materials[0], 1);
    const transform = new T.Matrix4();
    transform.elements[3] = 1;
    tree.setMatrixAt(0, transform);
    tree.setColorAt(0, new T.Color(1.3, 1, 1));
    scene.add(tree);
    const previous = pixelCoat.value;
    const street = pilotNightUniforms.uStreet;
    const night = street.value;
    const color = (model: number, enabled: boolean) => {
      pixelCoat.value = enabled;
      tree.material = materials[model];
      renderer.render(scene, camera);
      const rgba = new Uint8Array(4);
      gl.readPixels(2, 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      return rgba;
    };
    try {
      street.value = 0;
      const initial = color(2, false);
      const broad = color(2, true), pine = color(1, true);
      expect(broad[0]).toBeGreaterThan(broad[1]);
      expect(pine[1]).toBeGreaterThan(pine[0]);
      const araucaria = color(0, true);
      expect(araucaria[2]).toBeGreaterThan(pine[2]);
      expect(araucaria[1]).toBeGreaterThan(araucaria[0]);
      tree.setColorAt(0, new T.Color(.94, 1, 1));
      tree.instanceColor!.needsUpdate = true;
      const cool = color(2, true);
      expect(cool[1]).toBeGreaterThan(cool[0]);
      tree.setColorAt(0, new T.Color(1.3, 1, 1));
      tree.instanceColor!.needsUpdate = true;
      expect(color(2, false)).toEqual(initial);
      for (const rock of [3, 5]) expect(color(rock, true)).toEqual(color(rock, false));
      for (const ground of [4, 6]) expect(color(ground, true)).not.toEqual(color(ground, false));
      street.value = 1;
      expect(color(2, true)[0]).toBeLessThan(broad[0]);
      materials[2].color.setHex(0x995127);
      expect(color(2, true)).toEqual(color(2, false));
      expect(gl.getError()).toBe(0);
    } finally {
      street.value = night;
      pixelCoat.value = previous;
      tree.dispose();
      geometry.dispose();
      materials.forEach(material => material.dispose());
      renderer.dispose();
    }
  });
});
