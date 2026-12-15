import * as THREE from 'three';
import { facadeSurfaceUniforms } from './facade-surface';
import { loadFacadeSurface } from '../../../../tools/city-preview/facade-maps';
import { WALL_BRICK, WALL_SURFACES, wallSurfaceShader } from './wall-surface';

describe('Downtown facade surface', () => {
  it('loads the wall maps once as data textures and draws the pilot brick through the surface shader', async () => {
    const ready = loadFacadeSurface(4);
    expect(loadFacadeSurface(4)).toBe(ready);
    await ready;
    expect(facadeSurfaceUniforms.uFacadeReady.value).toBe(1);
    const map = facadeSurfaceUniforms.uConcreteAlbedo.value!;
    expect(map.colorSpace).toBe(THREE.NoColorSpace);
    expect(map.wrapS).toBe(THREE.RepeatWrapping);
    expect(map.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    expect(WALL_SURFACES['amWallRed']).toBe(WALL_BRICK);

    const renderer = new THREE.WebGLRenderer();
    renderer.setSize(64, 64);
    const shaderError = jasmine.createSpy('shaderError');
    renderer.debug.onShaderError = shaderError;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x888888, 2));
    const geometry = new THREE.PlaneGeometry(2, 2);
    const material = new THREE.MeshStandardMaterial({ color: 0x8e5f4b, roughness: 0.9 });
    wallSurfaceShader(material, WALL_BRICK);
    scene.add(new THREE.Mesh(geometry, material));
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, 0);
    const target = new THREE.WebGLRenderTarget(64, 64);
    const shoot = (): Uint8Array => {
      const pixels = new Uint8Array(64 * 64 * 4);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, 64, 64, pixels);
      return pixels;
    };
    const textured = shoot();
    const plain = new THREE.MeshStandardMaterial({ color: 0x8e5f4b, roughness: 0.9 });
    (scene.children[1] as THREE.Mesh).material = plain;
    const procedural = shoot();
    plain.dispose();
    expect(shaderError).not.toHaveBeenCalled();
    let changed = 0;
    for (let i = 0; i < textured.length; i += 4) {
      const d = Math.max(Math.abs(textured[i] - procedural[i]), Math.abs(textured[i + 1] - procedural[i + 1]), Math.abs(textured[i + 2] - procedural[i + 2]));
      if (d > 4) changed++;
    }
    // Same wall with and without the brick bond: mortar joints must show.
    expect(changed / (64 * 64)).toBeGreaterThan(0.05);
    target.dispose(); geometry.dispose(); material.dispose(); renderer.dispose();
  });
});
