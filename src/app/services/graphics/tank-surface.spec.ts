import * as THREE from 'three';
import { tankFittings, tankGeo } from '../city/building-kit';
import { TANK_ENAMEL, TANK_WOOD } from './tank-surface';
import { WALL_SURFACES, wallSurfaceShader } from './wall-surface';

describe('rooftop tank finishes', () => {
  it('renders weathered metal and wood on the cached tank with no extra textures', () => {
    expect(tankGeo()).toBe(tankGeo());
    expect(tankFittings()).toBe(tankFittings());
    expect(WALL_SURFACES['shopTank']).toBe(TANK_ENAMEL);
    expect(WALL_SURFACES['tankWood']).toBe(TANK_WOOD);
    const renderer = new THREE.WebGLRenderer();
    renderer.setSize(96, 96);
    const error = jasmine.createSpy('shaderError');
    renderer.debug.onShaderError = error;
    const camera = new THREE.OrthographicCamera(-0.7, 0.7, 0.7, -0.7, 0.1, 10);
    camera.position.set(2, 1.5, 2);
    camera.lookAt(0, 0.55, 0);
    const target = new THREE.WebGLRenderTarget(96, 96);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xffffff, 2));
    const material = new THREE.MeshStandardMaterial({ color: 0x8f9296 });
    const mesh = new THREE.Mesh(tankGeo(), material);
    scene.add(mesh);
    const shoot = (): Uint8Array => {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      const pixels = new Uint8Array(96 * 96 * 4);
      renderer.readRenderTargetPixels(target, 0, 0, 96, 96, pixels);
      return pixels;
    };
    wallSurfaceShader(material, 16);
    const plain = shoot();
    const textures = renderer.info.memory.textures;
    try {
      for (const kind of [TANK_ENAMEL, TANK_WOOD]) {
        wallSurfaceShader(material, kind);
        material.needsUpdate = true;
        const textured = shoot();
        let changed = 0;
        for (let i = 0; i < plain.length; i += 4) if (Math.abs(plain[i] - textured[i]) > 3) changed++;
        expect(changed).withContext(`surface ${kind}`).toBeGreaterThan(200);
      }
      expect(error).not.toHaveBeenCalled();
      expect(renderer.info.memory.textures).toBe(textures);
      expect(tankFittings().index!.count / 3).toBeLessThan(500);
    } finally {
      material.dispose(); target.dispose(); renderer.dispose();
    }
  });
});
