import * as T from 'three';
import { forestAssets } from './forest-assets';
import { facingTriangles } from './lod-facing';
import { STRIDE, vertexCache } from './lod-vertices';
import type { Plant } from './lod-batch';

describe('Campos conifer crowns', () => {
  const geometry = new T.PlaneGeometry(.5,.1).translate(0,.8,0);
  const trunk = new T.PlaneGeometry(.1,.05).translate(0,.05,0);
  const camera = new T.PerspectiveCamera();
  camera.position.set(0,0,-3);
  const offset = new T.Vector3();
  const plant = (model: number, level: number): Plant => ({
    key: String(model), model, level, origin: offset, size: 1, yaw: 0, distance: 3, tone: new T.Color()
  });

  it('keeps normalized trees and reduces each middle LOD without losing the trunk or tip', async () => {
    const assets = await forestAssets();
    expect(assets.levels?.length).toBe(3);
    for (const [near, mid] of assets.levels!) {
      expect(near.index!.count / 3).toBeLessThanOrEqual(3000);
      expect(mid.index!.count).toBeLessThan(near.index!.count);
      expect(mid.index!.count / 3).toBeLessThanOrEqual(1200);
      const pos = mid.getAttribute('position');
      const heights = Array.from(mid.index!.array, i => pos.getY(i));
      expect(Math.min(...heights)).toBeLessThan(.01);
      expect(Math.max(...heights)).toBeGreaterThan(.97);
    }
  });

  it('keeps back faces only for the nearest conifer crowns in the reduced index list', () => {
    const faces = facingTriangles([0,1,2].map(() => [geometry,geometry]));
    const stems = facingTriangles([0,1,2].map(() => [trunk]));
    for (const model of [0,1,2]) {
      expect(faces(plant(model,0),camera,offset,0).length).toBe(model < 2 ? 6 : 0);
      expect(faces(plant(model,1),camera,offset,1)).toEqual([]);
      expect(stems(plant(model,0),camera,offset,0)).toEqual([]);
    }
  });

  it('preserves the species and crown flag when a cached tree changes detail', () => {
    const cached = vertexCache([0,1,2].map(() => [geometry,geometry]));
    for (const model of [0,1,2]) {
      const near = cached(plant(model,0)).vertices;
      const mid = cached(plant(model,1)).vertices;
      for (let i=11; i<near.length; i+=STRIDE) {
        expect(near[i]).toBe(model < 2 ? model+3 : model);
        expect(mid[i]).toBe(model);
      }
      expect(cached(plant(model,0)).vertices).toBe(near);
    }
  });
});
