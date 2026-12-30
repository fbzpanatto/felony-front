import * as T from 'three';
import { ChunkViewCull, mountStaticTile } from '../../graphics/chunk-view-cull';
import { FADE, FIELD_RANGE, fieldShare } from './field-share';
import { RAIL_OFFSET, type RealRoad } from './real-road';
import type { SlopeSite } from './serra-clumps';
import { fieldBlocks, mountFieldGrass, type FieldBlock } from './serra-field';

describe('Living grass beside the road', () => {
  function meadow(): SlopeSite {
    const sample = (x: number, z: number): ReturnType<RealRoad['sample']> => ({
      offset: x, radius: 4, grade: 0, height: 0, cut: 0, along: z, gate: 0,
      structure: z >= 48 ? 'bridge' : 'road',
    });
    return {
      rect: { ix: 0, iz: 0, sizeX: 64, sizeZ: 64 },
      floor: (x, z) => .05 * x + .02 * z,
      allowed: x => x < 40,
      road: { sample },
    };
  }

  function finish<R>(steps: Generator<void, R>): R {
    let step = steps.next();
    while (!step.done) step = steps.next();
    return step.value;
  }

  const plant = (site: SlopeSite): FieldBlock[] => finish(fieldBlocks(site));

  it('stands on the ground, off the road, bridges and protected land, and grows back the same', () => {
    const site = meadow(), blocks = plant(site);
    expect(blocks.length).toBeGreaterThan(0);
    expect(blocks).toEqual(plant(site));
    for (const { x: bx, z: bz, roots, looks } of blocks) {
      for (let i = 0; i < roots.length; i += 4) {
        const x = roots[i] + bx, z = roots[i + 2] + bz;
        expect(x).toBeGreaterThanOrEqual(4 + RAIL_OFFSET + 1);
        expect(x).toBeLessThan(40);
        expect(z).toBeLessThan(48);
        expect(roots[i + 1]).toBeCloseTo(site.floor(x, z) - .02, 3);
        if (i) expect(looks[i + 2]).toBeGreaterThanOrEqual(looks[i - 2]);
      }
    }
    expect(plant({ ...site, allowed: () => false })).toEqual([]);
    expect(plant({ ...site, floor: x => 1.2 * x })).toEqual([]);
  });

  it('thins out with distance without leaving a tuft the shader still wants to show', () => {
    expect(fieldShare(0)).toBe(1);
    expect(fieldShare(FIELD_RANGE)).toBe(0);
    for (let far = 1; far <= FIELD_RANGE; far++) expect(fieldShare(far)).toBeLessThanOrEqual(fieldShare(far - 1));
    expect(FADE * fieldShare(0)).toBeGreaterThan(1);
  });

  it('draws in Anime only, near the camera only, and compiles', () => {
    const renderer = new T.WebGLRenderer();
    const shaderError = jasmine.createSpy('shaderError');
    renderer.debug.onShaderError = shaderError;
    const scene = new T.Scene(), root = new T.Group();
    finish(mountFieldGrass(root, root, meadow()));
    mountStaticTile(scene, root);
    const camera = new T.PerspectiveCamera(60, 1, .1, 220), cull = new ChunkViewCull();
    const tufts = (distance: number, anime: boolean): number => {
      camera.position.set(20, 6, -distance);
      camera.lookAt(20, 0, 30);
      scene.updateMatrixWorld(true);
      camera.updateMatrixWorld();
      cull.hide(scene, camera, undefined, false, anime);
      let count = 0;
      for (const mesh of root.children as T.Mesh<T.InstancedBufferGeometry>[]) if (mesh.visible) count += mesh.geometry.instanceCount;
      if (count) renderer.render(scene, camera);
      cull.show();
      return count;
    };
    try {
      const near = tufts(2, true), far = tufts(50, true);
      expect(near).toBeGreaterThan(far);
      expect(far).toBeGreaterThan(0);
      expect(tufts(FIELD_RANGE + 40, true)).toBe(0);
      expect(tufts(2, false)).toBe(0);
      expect(shaderError).not.toHaveBeenCalled();
      expect(renderer.getContext().getError()).toBe(0);
    } finally {
      for (const mesh of root.children as T.Mesh[]) mesh.geometry.dispose();
      renderer.dispose();
    }
  });
});
