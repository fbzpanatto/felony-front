import * as T from 'three';
import { pixelCoat } from '../../graphics/pixel-coat';
import { pilotNightUniforms } from '../../graphics/pilot-night';
import { facadeNight } from './facade-night';

describe('Campos Pixel Art architecture', () => {
  it('separates glass and roof finishes while preserving lit windows and classic colors', () => {
    const renderer = new T.WebGLRenderer();
    renderer.setSize(32, 32);
    const gl = renderer.getContext();
    const scene = new T.Scene().add(new T.AmbientLight(0xffffff, Math.PI));
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, .1, 15);
    camera.position.set(0, 3, 6);
    const geometry = new T.PlaneGeometry(2, 2).translate(0, 3, 2);
    const map = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    map.needsUpdate = true;
    const material = new T.MeshStandardMaterial({ map, color: 0x182437 });
    facadeNight(material, ['hotel-urbano']);
    const building = new T.InstancedMesh(geometry, material, 1);
    building.setColorAt(0, new T.Color(1, 1, 1));
    scene.add(building);
    const { uStreet, uRooms } = pilotNightUniforms;
    const saved = [uStreet.value, uRooms.value];
    const previous = pixelCoat.value;
    function render(pixel: boolean) {
      pixelCoat.value = pixel;
      renderer.render(scene, camera);
      const rgba = new Uint8Array(4);
      gl.readPixels(16, 16, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      return rgba;
    }
    try {
      uStreet.value = 0;
      const glass = render(false);
      expect(render(true)[2]).toBeGreaterThan(glass[2]);
      expect(render(false)).toEqual(glass);
      uRooms.value = 1;
      uStreet.value = 1;
      expect(render(true)[0]).toBeGreaterThan(glass[0]);
      uStreet.value = 0;
      const normals = geometry.getAttribute('normal');
      for (let i = 0; i < normals.count; i++) normals.setXYZ(i, 0, .8, .6);
      normals.needsUpdate = true;
      material.color.setHex(0xb2482b);
      const clay = render(false);
      expect(render(true)[0]).toBeGreaterThan(clay[0]);
      expect(render(false)).toEqual(clay);
      expect(gl.getError()).toBe(gl.NO_ERROR);
    } finally {
      [uStreet.value, uRooms.value] = saved;
      pixelCoat.value = previous;
      building.dispose();
      material.dispose();
      map.dispose();
      geometry.dispose();
      renderer.dispose();
    }
  });
});
