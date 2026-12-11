import * as THREE from 'three';
import { SHOP_SOLIDS } from '../../models/palette';
import { cityBatch } from './facade-lookup';
import { HAUSSMANN_ROOF } from './haussmann-surface';
import { GLASS, WALL_BRICK, WALL_CONCRETE, WALL_PLASTER, WALL_ROUGHCAST, WALL_SURFACES, wallSurfaceAlpha, wallSurfaceShader } from './wall-surface';
import { architecturalWallColor } from './architectural-wall-colors';
import { buildUnit } from '../city/shophouse';

describe('shared architectural realism', () => {
  it('textures office walls painted with trim colors without texturing the original trim', () => {
    const alias = architecturalWallColor('shopTrimSlate');
    const route = cityBatch({ atlas: {} }, alias);
    expect(route.key).toBe('solid');
    expect(route.color).toBeDefined();
    expect(WALL_SURFACES[alias]).toBe(WALL_PLASTER);
    expect(WALL_SURFACES['shopTrimSlate']).toBeUndefined();
    expect(architecturalWallColor('shopGlass')).toBe('shopGlass');
    for (const type of ['office', 'tower'] as const) {
      const keys: string[] = [];
      buildUnit({ box: key => keys.push(key), geo: key => keys.push(key) },
        { type, floors: 6, rect: { x: 0, z: 0, sx: 20, sz: 18 } }, true, 1, 4, true, true, true);
      expect(keys.some(key => key.startsWith('wall_shopTrim'))).withContext(type).toBeTrue();
      expect(keys).toContain('shopGlass');
    }
  });

  it('routes regional walls and houses through the pilot brick and plaster finishes in the solid batch', () => {
    const families: readonly (readonly [number, readonly string[]])[] = [
      [WALL_PLASTER, ['shopWallStone', 'amWallTan', 'euWallLime', 'euWallGrey', 'amWallGreen', 'euOchre', 'laWhite', 'laWallBlue', 'houseWhite', 'amHouseBlue',
        'shopWallSlate', 'shopWallTeal', 'shopWallUmber', 'shopWallPale']],
      [WALL_ROUGHCAST, ['shopWallSand']],
      [WALL_CONCRETE, ['laConcrete', 'amWallConcrete']],
      [WALL_BRICK, ['shopWallBrick', 'laBrick', 'houseClay', 'houseChimney']],
      [HAUSSMANN_ROOF, ['euZinc', 'houseRoofSlate']],
    ];
    for (const [surface, keys] of families) for (const key of keys) {
      const result = cityBatch({ atlas: {} }, key);
      expect(WALL_SURFACES[key]).withContext(key).toBe(surface);
      expect(result.key).toBe('solid');
      expect(result.color).withContext(key).toBeDefined();
    }
  });

  it('preserves dedicated PBR finishes and avoids applying Haussmann window proportions to other buildings', () => {
    expect(WALL_SURFACES['amWallRed']).toBe(WALL_BRICK);
    expect(WALL_SURFACES['shopGlass']).toBe(GLASS);
    expect(WALL_SURFACES['windowGlass']).toBe(GLASS);
    expect(WALL_SURFACES['shopTrim']).toBeUndefined();
  });

  it('shows stronger reflections at grazing angles and brighter sky in both camera modes', () => {
    const renderer = new THREE.WebGLRenderer();
    const shaderError = jasmine.createSpy('shaderError');
    renderer.debug.onShaderError = shaderError;
    const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    wallSurfaceShader(material);
    const geometry = new THREE.PlaneGeometry(2, 2);
    const batch = new THREE.BatchedMesh(1, 4, 6, material);
    const id = batch.addInstance(batch.addGeometry(geometry));
    const color = new THREE.Color(SHOP_SOLIDS['shopGlass']);
    batch.setColorAt(id, new THREE.Vector4(color.r, color.g, color.b, wallSurfaceAlpha(GLASS)));
    const scene = new THREE.Scene();
    scene.add(batch, new THREE.HemisphereLight(0xffffff, 0xffffff, 2));
    const target = new THREE.WebGLRenderTarget(64, 64);
    const pixel = new Uint8Array(4);
    try {
      renderer.setRenderTarget(target);
      for (const camera of [new THREE.PerspectiveCamera(40, 1, 0.1, 20), new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 20)]) {
        const blue = (x: number, y: number, z: number): number => {
          camera.position.set(x, y, z);
          camera.lookAt(0, 0, 0);
          renderer.render(scene, camera);
          renderer.readRenderTargetPixels(target, 32, 32, 1, 1, pixel);
          return pixel[2];
        };
        expect(blue(8, 0, 1.1)).withContext(camera.type).toBeGreaterThan(blue(0, 0, 8) + 10);
        expect(blue(0, -5, 4)).withContext(camera.type).toBeGreaterThan(blue(0, 5, 4) + 4);
      }
      expect(shaderError).not.toHaveBeenCalled();
    } finally {
      target.dispose(); batch.dispose(); geometry.dispose(); material.dispose(); renderer.dispose();
    }
  });
});
