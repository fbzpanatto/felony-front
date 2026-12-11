import * as THREE from 'three';
import { HAUSSMANN_WINDOW, haussmannOriginSeed } from './haussmann-surface';
import { pinLightToWorld, renderOrigin, worldOriginUniform } from './render-origin';
import { wallSurfaceAlpha, wallSurfaceShader } from './wall-surface';

const SIZE = 128;
const WORLD_X = 15000;
const ORIGIN_X = 14400;

describe('World origin uniform', () => {
  it('keeps the seed exact and float32 world reconstruction under the tolerance', () => {
    expect(haussmannOriginSeed(ORIGIN_X, 0)).toBe(10224);
    expect(haussmannOriginSeed(0, 4800)).toBe(5424);
    expect(Math.abs(Math.fround(Math.fround(600.37) + ORIGIN_X) - 15000.37)).toBeLessThan(0.002);
  });

  it('renders the same window pixels after the scene rebases, and differs without the uniform', () => {
    const renderer = new THREE.WebGLRenderer();
    const shaderError = jasmine.createSpy('shaderError');
    renderer.debug.onShaderError = shaderError;
    const material = new THREE.MeshStandardMaterial();
    wallSurfaceShader(material);
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const batch = new THREE.BatchedMesh(1, 24, 36, material);
    const id = batch.addInstance(batch.addGeometry(geometry));
    batch.setMatrixAt(id, new THREE.Matrix4().compose(new THREE.Vector3(WORLD_X, 6.65, -48), new THREE.Quaternion(), new THREE.Vector3(19.4, 13.3, 17.4)));
    batch.setColorAt(id, new THREE.Vector4(0.01, 0.02, 0.03, wallSurfaceAlpha(HAUSSMANN_WINDOW)));
    const scene = new THREE.Scene();
    const light = new THREE.HemisphereLight(0xffffff, 0x888888, 2);
    const lightBase = light.position.clone();
    scene.add(batch, light);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    const target = new THREE.WebGLRenderTarget(SIZE, SIZE);
    const shoot = (rendered: number, originX: number, seed: number): Uint8Array => {
      worldOriginUniform.value.set(originX, 0, 0, seed);
      scene.position.x = -rendered;
      renderOrigin.x = rendered;
      pinLightToWorld(light, lightBase, renderOrigin);
      camera.position.set(WORLD_X - rendered + 17, 12, -12);
      camera.lookAt(WORLD_X - rendered, 8, -39.3);
      scene.updateMatrixWorld(true);
      const pixels = new Uint8Array(SIZE * SIZE * 4);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, pixels);
      return pixels;
    };
    const differing = (a: Uint8Array, b: Uint8Array): number => {
      let count = 0;
      for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) count++;
      return count / (SIZE * SIZE);
    };
    try {
      const reference = shoot(0, 0, 0);
      const rebased = shoot(ORIGIN_X, ORIGIN_X, haussmannOriginSeed(ORIGIN_X, 0));
      const ideal = shoot(WORLD_X, WORLD_X, haussmannOriginSeed(WORLD_X, 0));
      const bare = shoot(ORIGIN_X, 0, 0);
      expect(differing(shoot(0, 0, 0), reference)).toBe(0);
      expect(differing(rebased, ideal)).toBeLessThan(0.005);
      expect(differing(rebased, reference)).toBeLessThan(0.005);
      expect(differing(bare, reference)).toBeGreaterThan(0.25);
      expect(shaderError).not.toHaveBeenCalled();
    } finally {
      worldOriginUniform.value.set(0, 0, 0, 0);
      renderOrigin.x = 0;
      batch.dispose(); geometry.dispose(); target.dispose(); material.dispose(); renderer.dispose();
    }
  });
});
