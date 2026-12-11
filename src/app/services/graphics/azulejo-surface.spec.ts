import * as THREE from 'three';
import { AZULEJO } from './azulejo-surface';
import { WALL_SURFACES, wallSurfaceShader } from './wall-surface';

describe('azulejo finish', () => {
  it('renders tile motifs on the GPU with the existing material pipeline', () => {
    expect(WALL_SURFACES['ptTileBlue']).toBe(AZULEJO);
    const renderer = new THREE.WebGLRenderer();
    renderer.setSize(96, 96);
    const shaderError = jasmine.createSpy('shaderError');
    renderer.debug.onShaderError = shaderError;
    const material = new THREE.MeshStandardMaterial({ color: 0xb5c3c7 });
    const geo = new THREE.PlaneGeometry(2, 2);
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(geo, material), new THREE.HemisphereLight(0xffffff, 0xffffff, 2));
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    camera.position.z = 3;
    const target = new THREE.WebGLRenderTarget(96, 96);
    const shoot = (): Uint8Array => {
      renderer.setRenderTarget(target); renderer.render(scene, camera);
      const pixels = new Uint8Array(96 * 96 * 4);
      renderer.readRenderTargetPixels(target, 0, 0, 96, 96, pixels);
      return pixels;
    };
    try {
      wallSurfaceShader(material, 16);
      const plain = shoot();
      const textures = renderer.info.memory.textures;
      wallSurfaceShader(material, AZULEJO); material.needsUpdate = true;
      const tiled = shoot();
      let changed = 0;
      for (let i = 0; i < tiled.length; i += 4) if (Math.abs(tiled[i] - plain[i]) > 3) changed++;
      expect(changed).toBeGreaterThan(400);
      expect(shaderError).not.toHaveBeenCalled();
      expect(renderer.info.memory.textures).toBe(textures);
    } finally {
      geo.dispose(); material.dispose(); target.dispose(); renderer.dispose();
    }
  });
});
