import * as T from 'three';
import { terrainCover } from './land-cover';
import { pixelCoat } from './pixel-coat';

describe('Pixel Art terrain', () => {
  it('separates grass and soil, preserves rock and restores the classic material', () => {
    const renderer = new T.WebGLRenderer();
    renderer.setSize(32, 32);
    const gl = renderer.getContext();
    const scene = new T.Scene().add(new T.AmbientLight(0xffffff, Math.PI));
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, .1, 20);
    camera.up.set(0, 0, -1);
    camera.position.y = 4;
    camera.lookAt(0, 0, 0);
    const geometry = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const map = new T.DataTexture(new Uint8Array([64, 64, 64, 255]), 1, 1);
    map.needsUpdate = true;
    const material = new T.MeshStandardMaterial({ map, vertexColors: true });
    material.defines = { ...material.defines, CAMPOS_BANKS: 1 };
    terrainCover(material);
    const soil = new T.BufferAttribute(new Float32Array(4), 1);
    const rock = new T.BufferAttribute(new Float32Array(4), 1);
    geometry.setAttribute('soilExposure', soil);
    geometry.setAttribute('rockExposure', rock);
    geometry.setAttribute('color', new T.BufferAttribute(new Float32Array(12).fill(.18), 3));
    scene.add(new T.Mesh(geometry, material));
    const previous = pixelCoat.value;
    const read = (enabled: boolean) => {
      pixelCoat.value = enabled;
      renderer.render(scene, camera);
      const pixels = new Uint8Array(32 * 32 * 4);
      gl.readPixels(0, 0, 32, 32, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels;
    };
    const green = (pixels: Uint8Array) => pixels.reduce((sum, c, i) =>
      i % 4 === 1 ? sum + c - pixels[i - 1] : sum, 0);
    try {
      const initial = read(false);
      const grass = read(true);
      expect(grass).not.toEqual(initial);
      expect(green(grass)).toBeGreaterThan(0);
      expect(read(false)).toEqual(initial);
      soil.array.fill(1);
      soil.needsUpdate = true;
      expect(green(read(true))).toBeLessThan(0);
      rock.array.fill(1);
      rock.needsUpdate = true;
      expect(read(true)).toEqual(read(false));
      expect(gl.getError()).toBe(0);
    } finally {
      pixelCoat.value = previous;
      geometry.dispose();
      map.dispose();
      material.dispose();
      renderer.dispose();
    }
  });
});
