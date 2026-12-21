import * as T from 'three';
import { townGroundMaterial } from '../places/campos-town/town-ground';
import { pixelCoat } from './pixel-coat';

describe('Meadow tone trial', () => {
  it('changes only open Pixel Art grass and restores the reference without extra draws', () => {
    const renderer = new T.WebGLRenderer();
    const errors = jasmine.createSpy('shaderError');
    renderer.debug.onShaderError = errors;
    const scene = new T.Scene().add(new T.AmbientLight(0xffffff, Math.PI));
    const camera = new T.OrthographicCamera(-8, 8, 8, -8, .1, 50);
    camera.position.y = 20;
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);
    const target = new T.WebGLRenderTarget(64, 64);
    const geometry = new T.PlaneGeometry(16, 16).rotateX(-Math.PI / 2);
    const soil = new T.Float32BufferAttribute([0, 0, 0, 0], 1);
    const rock = new T.Float32BufferAttribute([0, 0, 0, 0], 1);
    geometry.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(12).fill(.18), 3));
    geometry.setAttribute('rockExposure', rock);
    geometry.setAttribute('soilExposure', soil);
    const map = new T.DataTexture(new Uint8Array([64, 64, 64, 255]), 1, 1);
    const coverage = new Uint8Array([66, 151, 165, 0]);
    const overlay = new T.DataTexture(coverage, 1, 1);
    map.needsUpdate = overlay.needsUpdate = true;
    const pilotGrass = new T.MeshStandardMaterial({ map });
    const tile = { i: 0, j: 0, minX: -240, minZ: -180, h: [], roads: [] };
    const before = townGroundMaterial({ pilotGrass }, overlay, tile, false);
    const after = townGroundMaterial({ pilotGrass }, overlay, tile, true);
    const mesh = new T.Mesh(geometry, before);
    scene.add(mesh);
    const previous = pixelCoat.value;
    const read = (material: T.MeshStandardMaterial) => {
      mesh.material = material;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      expect(renderer.info.render.calls).toBe(1);
      const pixels = new Uint8Array(64 * 64 * 4);
      renderer.readRenderTargetPixels(target, 0, 0, 64, 64, pixels);
      return pixels;
    };
    try {
      pixelCoat.value = false;
      expect(read(after)).toEqual(read(before));
      pixelCoat.value = true;
      const grass = read(before);
      expect(read(after)).not.toEqual(grass);
      expect(read(before)).toEqual(grass);
      for (const zoom of [8, .125]) {
        camera.zoom = zoom;
        camera.updateProjectionMatrix();
        expect(read(after)).withContext(`zoom ${zoom}`).toEqual(read(before));
      }
      camera.zoom = 1;
      camera.updateProjectionMatrix();
      coverage[3] = 128;
      overlay.needsUpdate = true;
      expect(read(after)).toEqual(read(before));
      coverage[3] = 0;
      overlay.needsUpdate = true;
      for (const attribute of [soil, rock]) {
        attribute.array.fill(.3);
        attribute.needsUpdate = true;
        expect(read(after)).toEqual(read(before));
        attribute.array.fill(0);
        attribute.needsUpdate = true;
      }
      expect(errors).not.toHaveBeenCalled();
    } finally {
      pixelCoat.value = previous;
      for (const resource of [geometry, map, overlay, before, after, pilotGrass, target, renderer]) resource.dispose();
    }
  });
});
