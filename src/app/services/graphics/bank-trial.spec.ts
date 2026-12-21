import * as T from 'three';
import { townGroundMaterial } from '../places/campos-town/town-ground';
import { roadGroundMaterial } from '../places/real-road/road-mesh';
import { pixelCoat } from './pixel-coat';

describe('Dry SP-123 bank trial', () => {
  it('keeps trial materials separate from shared road and meadow caches', () => {
    const materials = { pilotGrass: new T.MeshStandardMaterial() };
    const trial = roadGroundMaterial(materials, true, true);
    expect(roadGroundMaterial(materials, true, true)).toBe(trial);
    expect(trial.defines?.['BANK_TRIAL']).toBe(1);
    const base = roadGroundMaterial(materials, true);
    expect(base).not.toBe(trial);
    expect(base.defines?.['BANK_TRIAL']).toBeUndefined();
    expect(roadGroundMaterial(materials, false, true)).toBe(roadGroundMaterial(materials));
    const overlay = new T.Texture();
    const tile = { i: 0, j: 0, minX: -240, minZ: -180, h: [], roads: [] };
    for (const meadow of [false, true]) {
      const town = townGroundMaterial(materials, overlay, tile, meadow);
      expect(town.defines?.['BANK_TRIAL']).toBeUndefined();
      expect(!!town.defines?.['MEADOW_TRIAL']).toBe(meadow);
      town.dispose();
    }
    overlay.dispose();
    materials.pilotGrass.dispose();
  });

  it('changes only intermediate dry soil and restores the original pixels', () => {
    const renderer = new T.WebGLRenderer();
    const scene = new T.Scene().add(new T.AmbientLight(0xffffff, Math.PI));
    const target = new T.WebGLRenderTarget(64, 64);
    const camera = new T.OrthographicCamera(-8, 8, 8, -8, .1, 50);
    camera.up.set(0, 0, -1);
    const geometry = new T.PlaneGeometry(16, 16).rotateX(-Math.PI / 2);
    const soil = new T.Float32BufferAttribute(new Float32Array(4), 1);
    const rock = new T.Float32BufferAttribute(new Float32Array(4), 1);
    geometry.setAttribute('soilExposure', soil);
    geometry.setAttribute('rockExposure', rock);
    geometry.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(12).fill(.18), 3));
    const map = new T.DataTexture(new Uint8Array([64, 64, 64, 255]), 1, 1);
    map.needsUpdate = true;
    const materials = { pilotGrass: new T.MeshStandardMaterial({ map }) };
    const mesh = new T.Mesh(geometry, roadGroundMaterial(materials, true));
    scene.add(mesh);
    const previous = pixelCoat.value;
    let position = 0;
    const read = (z: number, earth: number, stone: number, trial: boolean) => {
      geometry.translate(0, 0, z - position);
      position = z;
      camera.position.set(0, 20, z);
      camera.lookAt(0, 0, z);
      soil.array.fill(earth);
      rock.array.fill(stone);
      soil.needsUpdate = rock.needsUpdate = true;
      mesh.material = roadGroundMaterial(materials, true, trial);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      expect(renderer.info.render.calls).toBe(1);
      const pixels = new Uint8Array(64 * 64 * 4);
      renderer.readRenderTargetPixels(target, 0, 0, 64, 64, pixels);
      return pixels;
    };
    try {
      pixelCoat.value = false;
      expect(read(8200, .3, 0, true)).toEqual(read(8200, .3, 0, false));
      pixelCoat.value = true;
      for (const z of [1800, 8200]) {
        const original = read(z, .3, 0, false);
        expect(read(z, .3, 0, true)).not.toEqual(original);
        expect(read(z, .3, 0, false)).toEqual(original);
      }
      for (const [z, earth, stone] of [[8200, 0, 0], [8200, 1, 0], [8200, .3, .01],
        [0, .3, 0], [3650, .3, 0], [10650, .3, 0]]) {
        expect(read(z, earth, stone, true)).withContext(`${z}/${earth}/${stone}`)
          .toEqual(read(z, earth, stone, false));
      }
    } finally {
      pixelCoat.value = previous;
      for (const resource of [geometry, map, materials.pilotGrass, target, renderer]) resource.dispose();
    }
  });
});
