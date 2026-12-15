import * as THREE from 'three';
import { cityBatch } from './facade-lookup';
import { loadFacadeSurface } from '../../../../tools/city-preview/facade-maps';
import { URBAN_CONCRETE, URBAN_PAVERS, URBAN_SURFACES } from './urban-surface';
import { wallSurfaceAlpha, wallSurfaceShader } from './wall-surface';

describe('urban ground surfaces', () => {
  it('keeps concrete yards and curbs in the existing shared solid bucket', () => {
    const source = { atlas: {} };
    for (const [key, surface] of Object.entries(URBAN_SURFACES)) {
      const batch = cityBatch(source, key);
      expect(batch.key).toBe('solid');
      expect(batch.surface).toBe(surface);
      expect(batch.color).toBeDefined();
    }
    expect(cityBatch(source, 'courtConcrete').color).not.toBe(cityBatch(source, 'dark').color);
    expect(cityBatch(source, 'sidewalk').key).toBe('apron');
  });

  it('renders the same world-aligned paving across split batches and rebuilt chunks', async () => {
    await loadFacadeSurface(1);
    const renderer = new THREE.WebGLRenderer();
    renderer.setSize(96, 96);
    const shaderError = jasmine.createSpy('shaderError');
    renderer.debug.onShaderError = shaderError;
    const map = new THREE.DataTexture(new Uint8Array([
      180, 160, 140, 255, 140, 130, 120, 255,
      150, 145, 135, 255, 190, 175, 155, 255,
    ]), 2, 2);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.needsUpdate = true;
    const normal = new THREE.DataTexture(new Uint8Array([
      145, 128, 250, 255, 128, 148, 250, 255,
      110, 128, 250, 255, 128, 110, 250, 255,
    ]), 2, 2);
    normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
    normal.needsUpdate = true;
    const material = new THREE.MeshStandardMaterial({ map, normalMap: normal, normalScale: new THREE.Vector2(0.28, 0.28) });
    wallSurfaceShader(material, URBAN_PAVERS);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x888888, 2));
    const camera = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.1, 30);
    camera.position.set(-80, 10, 120); camera.up.set(0, 0, -1); camera.lookAt(-80, 0, 120);
    const target = new THREE.WebGLRenderTarget(96, 96);
    const geometry = new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2);
    const whole = new THREE.Mesh(geometry, material);
    whole.position.set(-80, 0, 120); scene.add(whole);
    const shoot = (): Uint8Array => {
      const pixels = new Uint8Array(96 * 96 * 4);
      renderer.setRenderTarget(target); renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, 96, 96, pixels);
      return pixels;
    };
    const original = shoot();
    scene.remove(whole);
    const half = new THREE.PlaneGeometry(4, 8).rotateX(-Math.PI / 2);
    const build = (): THREE.BatchedMesh => {
      const batch = new THREE.BatchedMesh(2, 4, 6, material);
      const id = batch.addGeometry(half);
      for (const x of [-2, 2]) batch.setMatrixAt(batch.addInstance(id), new THREE.Matrix4().makeTranslation(x, 0, 0));
      batch.position.set(-80, 0, 120); scene.add(batch);
      return batch;
    };
    const split = build();
    const divided = shoot();
    let maxDelta = 0;
    for (let i = 0; i < original.length; i++) maxDelta = Math.max(maxDelta, Math.abs(original[i] - divided[i]));
    expect(maxDelta).toBeLessThanOrEqual(2);
    scene.remove(split); split.dispose();
    const rebuilt = build();
    expect(shoot()).toEqual(divided);
    const concrete = new THREE.MeshStandardMaterial();
    wallSurfaceShader(concrete);
    rebuilt.material = concrete;
    for (let i = 0; i < 2; i++) rebuilt.setColorAt(i, new THREE.Vector4(0.38, 0.38, 0.34, wallSurfaceAlpha(URBAN_CONCRETE)));
    const concretePixels = shoot();
    const brightest = concretePixels.reduce((max, value, i) => i % 4 === 3 ? max : Math.max(max, value), 0);
    expect(brightest).toBeGreaterThan(20);
    expect(shaderError).not.toHaveBeenCalled();
    rebuilt.dispose(); geometry.dispose(); half.dispose(); material.dispose(); concrete.dispose();
    map.dispose(); normal.dispose(); target.dispose(); renderer.dispose();
  });
});
