import * as THREE from 'three';
import { TILE_DEPTH_M, TILE_WIDTH_M } from '../../models/world-descriptor';
import { capivariReflection } from '../places/campos-town/park-surfaces';
import { townGroundMaterial } from '../places/campos-town/town-ground';
import { cityLandCover, inlandWater, seaWater } from './land-cover';
import { pixelCoat } from './pixel-coat';
import { waterLight } from './pixel-water';
import { waterPhase } from './water-surface';

describe('water surface', () => {
  it('moves ripples without animating dry ground or adding a pass', () => {
    const renderer = new THREE.WebGLRenderer();
    const error = jasmine.createSpy('shaderError');
    renderer.debug.onShaderError = error;
    const camera = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
    camera.position.set(14, 17, 14);
    camera.lookAt(0, 0, 0);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xc2d7ff, 0x827d80, 1.6));
    scene.fog = new THREE.FogExp2(0xc2ccdb, 0.002);
    const target = new THREE.WebGLRenderTarget(48, 48);
    const geometry = new THREE.PlaneGeometry(24, 24).rotateX(-Math.PI / 2);
    for (const name of ['rockExposure', 'soilExposure']) {
      geometry.setAttribute(name, new THREE.Float32BufferAttribute([0, 0, 0, 0], 1));
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(12).fill(.18), 3));
    const map = new THREE.DataTexture(new Uint8Array([30, 64, 12, 255]), 1, 1);
    map.needsUpdate = true;
    const pilotGrass = new THREE.MeshStandardMaterial({ map });
    const river = new THREE.MeshStandardMaterial();
    const sea = seaWater();
    const seaTile = new THREE.PlaneGeometry(TILE_WIDTH_M, TILE_DEPTH_M).rotateX(-Math.PI / 2);
    cityLandCover(pilotGrass, river);
    const coverage = new Uint8Array([2, 13, 255, 255]);
    const mask = new THREE.DataTexture(coverage, 1, 1);
    mask.needsUpdate = true;
    const ground = townGroundMaterial({ pilotGrass }, mask, { i: 0, j: 0, minX: -240, minZ: -180, h: [], roads: [] });
    geometry.setAttribute('bedDepth', new THREE.Float32BufferAttribute([1, 1, 1, 1], 1));
    const mesh = new THREE.Mesh(geometry, river);
    scene.add(mesh);
    const previous = waterPhase.value;
    const originalMode = pixelCoat.value;
    const originalLight = waterLight.value.clone();
    const sample = (phase: number) => {
      waterPhase.value = phase;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      expect(renderer.info.render.calls).toBe(1);
      const pixels = new Uint8Array(48 * 48 * 4);
      renderer.readRenderTargetPixels(target, 0, 0, 48, 48, pixels);
      return pixels;
    };
    try {
      pixelCoat.value = false;
      waterLight.value.set(.5, .7071, .5, 0);
      for (const material of [river, inlandWater(), sea]) {
        mesh.geometry = material === sea ? seaTile : geometry;
        mesh.material = material;
        const still = sample(0), moving = sample(1 / 128);
        pixelCoat.value = true;
        if (material === sea) expect(sample(0)).toEqual(still);
        else expect(sample(0)).not.toEqual(still);
        pixelCoat.value = false;
        expect(moving.some((value, i) => Math.abs(value - still[i]) > 2)).withContext(material === sea ? 'sea' : material === river ? 'river' : 'lake').toBeTrue();
      }
      mesh.geometry = geometry;
      geometry.setAttribute('waterFlow',new THREE.Float32BufferAttribute([0,1,0,1,0,1,0,1],2));
      mesh.material = inlandWater();
      const upstream = sample(0), downstream = sample(1/128);
      expect(downstream.some((value,i) => Math.abs(value-upstream[i]) > 2)).toBeTrue();
      const wrapped = sample(1);
      expect(wrapped).toEqual(upstream);
      pixelCoat.value = true;
      const flowing = sample(0);
      expect(flowing).not.toEqual(upstream);
      expect(sample(1 / 128)).not.toEqual(flowing);
      expect(sample(1)).toEqual(flowing);
      const depth = geometry.getAttribute('bedDepth');
      const atDepth = (meters: number) => {
        for (let i = 0; i < depth.count; i++) depth.setX(i, meters);
        depth.needsUpdate = true;
        return sample(0);
      };
      const gravel = atDepth(.08), shelf = atDepth(.54), channel = atDepth(1.8);
      const sum = (pixels: Uint8Array, index: number) =>
        pixels.reduce((total, v, i) => total + (i % 4 === index ? v : 0), 0);
      expect(sum(gravel,0)).toBeGreaterThan(sum(shelf,0));
      expect(sum(shelf,1)).toBeGreaterThan(sum(channel,1));
      expect(atDepth(1)).toEqual(flowing);
      pixelCoat.value = false;
      expect(sample(0)).toEqual(upstream);
      geometry.deleteAttribute('waterFlow');
      const lake = inlandWater(capivariReflection);
      expect(lake).toBe(inlandWater(capivariReflection));
      expect(lake).not.toBe(inlandWater());
      const uv = geometry.getAttribute('uv');
      for (let i=0; i<uv.count; i++) uv.setXY(i,348+uv.getX(i),-300+uv.getY(i));
      uv.needsUpdate = true;
      mesh.material = lake;
      const morning = sample(0);
      expect(morning.some((value, i) => i%4 === 2 && value > 0 && value < 244)).toBeTrue();
      expect(sample(.125)).not.toEqual(morning);
      pixelCoat.value = true;
      const pixelLake = sample(0);
      expect(pixelLake).not.toEqual(morning);
      expect(sample(.125)).not.toEqual(pixelLake);
      waterLight.value.w = 1;
      expect(sample(0)).not.toEqual(pixelLake);
      pixelCoat.value = false;
      expect(sample(0)).toEqual(morning);
      mesh.material = ground;
      coverage.fill(0);
      mask.needsUpdate = true;
      expect(sample(0)).toEqual(sample(1 / 128));
      expect(error).not.toHaveBeenCalled();
    } finally {
      pixelCoat.value = originalMode;
      waterLight.value.copy(originalLight);
      waterPhase.value = previous;
      for (const resource of [target, geometry, river, sea, seaTile, ground, pilotGrass, map, mask, renderer]) resource.dispose();
    }
  });
});
