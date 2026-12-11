import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { intersects } from '../../models/organic-district-geometry';
import { planOrganicDistrictParcels } from '../../models/organic-district-parcels';
import { DEFAULT_ORGANIC_DISTRICT_RECIPE, planOrganicDistrict } from '../../models/organic-district';
import { districtPolygonArea, districtRectangle, intersectDistrictPolygons } from '../../models/organic-junction-layout';
import type { GameStateService } from '../game-state.service';
import type { GraphicsService } from '../graphics.service';
import { ChunkMesh, type Chunk, type PreparoDeChunk } from './chunk-mesh';
import { OrganicDistrictChunkSource } from './organic-district-chunks';
import { measureOrganicDistrictNative } from './organic-district-native';
import { organicSurfaceY } from './organic-district-surfaces';
import { ChunkStreaming } from './streaming';

const material = new THREE.MeshBasicMaterial();
const shared = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const graphics = {
  geo: { box: new THREE.BoxGeometry(), plane: shared, roadPlane: shared },
  mat: { solid: material },
  cityBatch: (key: string) => ({ key, shadow: false }),
  batchCull: { attach: () => {} },
} as unknown as GraphicsService;

function source(): OrganicDistrictChunkSource {
  const roads = planOrganicDistrict(DEFAULT_ORGANIC_DISTRICT_RECIPE);
  if (roads.status !== 'planned') throw new Error('Road fixture did not fit');
  const parcels = planOrganicDistrictParcels(roads, measureOrganicDistrictNative);
  if (parcels.status !== 'planned') throw new Error('Parcel fixture did not fit');
  return new OrganicDistrictChunkSource(graphics, roads, parcels);
}

function preparation(feed: OrganicDistrictChunkSource, key: string): PreparoDeChunk {
  const { i, j } = feed.cells.get(key)!;
  const work = feed.prepare(i, j, key);
  for (;;) {
    const result = work.next();
    if (result.done) return result.value;
  }
}

function signature(chunk: Chunk): unknown {
  const matrix = new THREE.Matrix4();
  return chunk.ownedBatches.map(mesh => [mesh.geometry.getAttribute('position').array,
    Array.from({ length: mesh.instanceCount }, (_, i) => { mesh.getMatrixAt(i, matrix); return matrix.toArray(); })]);
}

function supportHits(chunk: Chunk, x: number, z: number): THREE.Intersection[] {
  const ray = new THREE.Raycaster(new THREE.Vector3(x, 15, z), new THREE.Vector3(0, -1, 0));
  return chunk.ownedBatches.flatMap(batch => {
    const ids = batch.userData['organicSupportIds'] as readonly number[];
    return ids.length ? ray.intersectObject(batch).filter(hit => ids.includes(hit.batchId!)) : [];
  });
}

describe('isolated organic district mounting', () => {
  let feed: OrganicDistrictChunkSource;
  let scene: THREE.Scene;
  let mesh: ChunkMesh;
  let stream: ChunkStreaming;

  beforeEach(() => {
    feed = source();
    scene = new THREE.Scene();
    mesh = new ChunkMesh(graphics, [], []);
    mesh.setScene(scene);
    const state = { quality: () => 'HIGH', forceRebuild: () => 0 } as unknown as GameStateService;
    stream = new ChunkStreaming(state, mesh, [], [], [], (i, j, key) => feed.prepare(i, j, key));
    stream.setScene(scene);
    stream.setOrganicPreview(feed);
  });

  afterEach(() => stream.reset());

  it('partitions each cell once and mounts support at the inspected grade without the legacy plane', () => {
    let ramps = 0;
    for (const [key, { i, j }] of feed.cells) {
      const inspection = feed.inspect(i, j)!;
      const chunk = mesh.montarChunk(preparation(feed, key));
      stream.chunks.set(key, chunk);
      expect(chunk.group.children.every(child => child instanceof THREE.BatchedMesh)).toBeTrue();
      expect(chunk.group.userData['organic']).toBe(inspection);
      let area = 0;
      for (const [index, surface] of inspection.surfaces.entries()) {
        const ring = surface.points ?? districtRectangle(surface.bounds);
        area += districtPolygonArea(ring);
        expect(inspection.surfaces.slice(index + 1).some(other => intersects(surface.bounds, other.bounds)
          && intersectDistrictPolygons(ring, other.points ?? districtRectangle(other.bounds)).length > 0)).toBeFalse();
        const pivot = ring.reduce((p, q) => ({ x: p.x + q.x / ring.length, z: p.z + q.z / ring.length }), { x: 0, z: 0 });
        const x = 0.93 * pivot.x + 0.07 * ring[1].x;
        const z = 0.93 * pivot.z + 0.07 * ring[1].z;
        const hits = supportHits(chunk, x, z);
        expect(hits.length).withContext(surface.kind).toBeGreaterThan(0);
        expect(hits[0]?.point.y).withContext(surface.kind).toBeCloseTo(organicSurfaceY(surface, x, z), 5);
        if (surface.grade) ramps++;
      }
      expect(area).toBeCloseTo(CONFIG.CHUNK ** 2, 6);
    }
    expect(ramps).toBeGreaterThan(0);
  });

  it('pins a crossing asset owner outside the normal visible radius and releases resources before exact rebuilding', () => {
    const pair = [...feed.cells].map(([key, cell]) => ({ key, cell, ownerKey: feed.ownerKeys(key)[0] }))
      .find(({ ownerKey }) => ownerKey !== undefined)!;
    const owner = feed.cells.get(pair.ownerKey)!;
    const x = (pair.cell.i + 2 * Math.sign(pair.cell.i - owner.i)) * CONFIG.CHUNK;
    const z = (pair.cell.j + 2 * Math.sign(pair.cell.j - owner.j)) * CONFIG.CHUNK;
    const fill = (): void => {
      for (let i = 0; i < 160; i++) stream.update(x, z);
    };
    fill();
    const original = stream.chunks.get(pair.ownerKey)!;
    expect(Math.max(Math.abs(owner.i - Math.round(x / CONFIG.CHUNK)), Math.abs(owner.j - Math.round(z / CONFIG.CHUNK))))
      .toBeGreaterThan(2);
    expect(original.group.visible).toBeTrue();
    expect(stream.chunks.get(pair.key)?.group.visible).toBeTrue();
    const owned = [...stream.chunks.values()].flatMap(chunk => chunk.group.userData['organic'].ownedAssetIds as string[]);
    expect(new Set(owned).size).toBe(owned.length);
    const before = signature(original);
    const sources = original.ownedGeos.map(geo => spyOn(geo, 'dispose').and.callThrough());
    const batches = original.ownedBatches.map(batch => spyOn(batch, 'dispose').and.callThrough());
    const sharedDispose = spyOn(shared, 'dispose');
    for (let i = 0; i <= feed.cells.size; i++) stream.update(x + CONFIG.CHUNK * 30, z);
    expect(scene.children.length).toBe(0);
    for (const dispose of [...sources, ...batches]) expect(dispose).toHaveBeenCalledTimes(1);
    stream.reset();
    stream.reset();
    for (const dispose of [...sources, ...batches]) expect(dispose).toHaveBeenCalledTimes(1);
    expect(sharedDispose).not.toHaveBeenCalled();
    fill();
    expect(stream.chunks.get(pair.ownerKey)).not.toBe(original);
    expect(signature(stream.chunks.get(pair.ownerKey)!)).toEqual(before);
  });

  it('releases an organic chunk abandoned during assembly, including a yielded batch and its source geometry', () => {
    const [key] = feed.cells.keys();
    const prep = preparation(feed, key);
    const sources = prep.organic!.ownedGeos.map(geo => spyOn(geo, 'dispose').and.callThrough());
    const release = spyOn(THREE.BatchedMesh.prototype, 'dispose').and.callThrough();
    const steps = mesh.montarPassos(prep);
    expect(steps.next().done).toBeFalse();
    expect(scene.children.length).toBe(0);
    steps.return(undefined as never);
    expect(release).toHaveBeenCalledTimes(1);
    for (const dispose of sources) expect(dispose).toHaveBeenCalledTimes(1);
    expect(scene.children.length).toBe(0);
  });
});
