import * as THREE from 'three';
import { BatchCuller } from './batch-cull';
import { Buckets } from './buckets';
import { ChunkMesh } from './chunk-mesh';
import { framePanel, shutterPanel, wallPanel } from './building-kit/openings';
import { latticeGeo, shutterGeo } from './building-kit/facade-details';
import { siloGeo, tankGeo, containerGeo, chimneyGeo, drumGeo } from './building-kit/props';
import { domeGeo } from './building-kit/roofs';
import { distanceModel } from './building-lod';
import { compactBuildingGeometry } from './building-kit/compact-geometry';
import { apartmentRailings } from './apartment-railings';
import { PILOT_CROWN } from './pilot-flora';
import type { GraphicsService } from '../graphics.service';

describe('Building distance models', () => {
  it('reuses smaller indexed models with matching attributes', () => {
    for (const near of [framePanel('tall', 4, 3), shutterPanel('std', 2, 2), latticeGeo(4), shutterGeo(),
      siloGeo(), tankGeo(), containerGeo(), chimneyGeo(), drumGeo(), domeGeo(), apartmentRailings(4, 2, true), apartmentRailings(3, 2, false), PILOT_CROWN]) {
      const far = distanceModel(near)!;
      expect(distanceModel(near)).toBe(far);
      expect(distanceModel(compactBuildingGeometry(near))).toBe(far);
      expect(far.index!.count).toBeLessThan(near.index!.count);
      expect(far.index!.count).toBeGreaterThan(0);
      expect(Object.keys(far.attributes).sort()).toEqual(Object.keys(near.attributes).sort());
      far.computeBoundingSphere();
      expect(Number.isFinite(far.boundingSphere!.radius)).toBeTrue();
    }
  });

  it('restores full detail and keeps shadow ranges independent of zoom and collision', () => {
    const cull = new BatchCuller(), scene = new THREE.Scene();
    const graphics = {
      geo: { box: new THREE.BoxGeometry(), plane: new THREE.PlaneGeometry() },
      mat: { solid: new THREE.MeshStandardMaterial({ vertexColors: true }) },
      cityBatch: () => ({ key: 'solid', color: 0xffeeaa, shadow: true }),
      batchCull: cull, pilotAsphalt: () => 'solid',
    } as unknown as GraphicsService;
    const bk = new Buckets(graphics);
    bk.geo('solid', containerGeo(), 0, 0, 0, 4, 3, 2);
    bk.geo('solid', containerGeo(), 5, 0, 0, 4, 3, 2);
    bk.geo('solid', wallPanel('std', 2, 2), 0, 0, -2, 6, 6, 1);
    bk.solid(0, 0, 2, 1);
    const mesh = new ChunkMesh(graphics, []);
    mesh.setScene(scene);
    const chunk = mesh.montarChunk({ key: '0,0', cx: 0, cy: 0, arms: 0, bk, kinds: [], lots: [], chunkServices: [] });
    const [batch] = chunk.ownedBatches;
    const colors = batch.geometry.getAttribute('color');
    expect(Array.from(colors.array).some(value => Math.abs(value - 0.82) < 1e-5)).toBeTrue();
    const internals = batch as unknown as { _multiDrawCounts: Int32Array; _multiDrawStarts: Int32Array; onBeforeShadow(): void; onAfterShadow(): void };
    const camera = new THREE.OrthographicCamera(-20, 20, 20, -20, -100, 100);
    const renderer = { domElement: { height: 800 }, shadowMap: { enabled: true }, initTexture() {} } as unknown as THREE.WebGLRenderer;
    const tick = (zoom: number) => {
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
      for (let i = 0; i < 10; i++) cull.tick(renderer, camera, camera, { x: 0, z: 0 });
      return internals._multiDrawCounts[0];
    };
    const count = tick(1), start = internals._multiDrawStarts[0];
    expect(count).toBe(containerGeo().index!.count);
    internals.onBeforeShadow();
    expect(internals._multiDrawCounts[0]).toBe(36);
    expect(internals._multiDrawStarts[0]).not.toBe(start);
    internals.onAfterShadow();
    expect(internals._multiDrawStarts[0]).toBe(start);
    expect(tick(0.3)).toBe(36);
    expect(tick(0.4)).toBe(36);
    expect(tick(1)).toBe(count);
    expect(tick(0.4)).toBe(count);
    expect(batch.getGeometryIdAt(0)).toBe(batch.getGeometryIdAt(1));
    expect(chunk.group.userData['solidos']).toEqual([{ x: 0, z: 0, hw: 2, hd: 1, tag: undefined }]);
  });
});
