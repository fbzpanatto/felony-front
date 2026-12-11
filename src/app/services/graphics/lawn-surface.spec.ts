import * as THREE from 'three';
import { lawnSurfaceUniforms, loadLawnSurface } from './lawn-surface';
import { LAWN, wallSurfaceShader } from './wall-surface';

describe('baked lawn surface', () => {
  it('loads once with mipmaps and renders through the actual surface shader', async () => {
    const ready = loadLawnSurface(4);
    expect(loadLawnSurface(4)).toBe(ready);
    await ready;
    expect(lawnSurfaceUniforms.uLawnMapReady.value).toBe(1);
    const map = lawnSurfaceUniforms.uLawnMap.value!;
    expect(map.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(map.wrapS).toBe(THREE.RepeatWrapping);
    expect(map.wrapT).toBe(THREE.RepeatWrapping);
    expect(map.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    expect(map.generateMipmaps).toBeTrue();
    const renderer = new THREE.WebGLRenderer();
    renderer.setSize(64, 64);
    const shaderError = jasmine.createSpy('shaderError');
    renderer.debug.onShaderError = shaderError;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x888888, 2));
    const geometry = new THREE.PlaneGeometry(12, 12).rotateX(-Math.PI / 2);
    const material = new THREE.MeshStandardMaterial({ color: 0x4f7d34, roughness: 0.9 });
    wallSurfaceShader(material, LAWN);
    scene.add(new THREE.Mesh(geometry, material));
    const camera = new THREE.OrthographicCamera(-6, 6, 6, -6, 0.1, 100);
    camera.position.set(0, 10, 0); camera.up.set(0, 0, -1); camera.lookAt(0, 0, 0);
    const target = new THREE.WebGLRenderTarget(64, 64);
    renderer.setRenderTarget(target); renderer.render(scene, camera);
    const pixel = new Uint8Array(4);
    renderer.readRenderTargetPixels(target, 32, 32, 1, 1, pixel);
    expect(shaderError).not.toHaveBeenCalled();
    expect(pixel[1]).toBeGreaterThan(pixel[0]);
    expect(pixel[1]).toBeGreaterThan(pixel[2]);
    expect(pixel[3]).toBe(255);
    target.dispose(); geometry.dispose(); material.dispose(); renderer.dispose();
  });
});
