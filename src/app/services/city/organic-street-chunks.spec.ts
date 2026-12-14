import * as THREE from 'three';
import { SIDEWALK_H } from '../../models/city-levels';
import { CONFIG } from '../../models/constants';
import { districtCellAt, intersects } from '../../models/organic-district-geometry';
import type { NativeParcelAsset, NativeParcelMeasure } from '../../models/organic-district-parcels';
import { districtPolygonArea, districtRectangle, intersectDistrictPolygons } from '../../models/organic-junction-layout';
import { buildStreetCity, type StreetCity } from '../../models/organic-street-city';
import { strictlyInside } from '../../models/organic-street-parcels';
import { buildStreetRegion } from '../../models/organic-street-region';
import type { GameStateService } from '../game-state.service';
import type { GraphicsService } from '../graphics.service';
import { ChunkMesh, type Chunk, type PreparoDeChunk } from './chunk-mesh';
import { CityCollision } from './city-collision';
import { materializeOrganicDistrictNative, measureOrganicDistrictNative, orientNativeColliders } from './organic-district-native';
import { organicSurfaceContains, sampleOrganicDistrictSurface, type DistrictElevationBoundary } from '../../models/organic-district-surfaces';
import type { StreetPointCm } from '../../models/organic-street-network';
import { organicSurfaceY } from './organic-district-surfaces';
import { isMedianStub, StreetCityChunkSource } from './organic-street-chunks';
import { Signals } from './signals';
import { streetLandscaping } from './street-landscaping';
import { ChunkStreaming } from './streaming';

const MAIN_SEEDS = ['00000000000000000000000000000000', '12345678901234567890123456789012', 'deadbeefdeadbeefdeadbeefdeadbeef'];
const material = new THREE.MeshBasicMaterial();
const shared = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const graphics = {
  geo: { box: new THREE.BoxGeometry(), plane: shared, roadPlane: shared },
  mat: { solid: material },
  cityBatch: (key: string) => ({ key, shadow: false }),
  batchCull: { attach: () => {} },
} as unknown as GraphicsService;

const assets = new Map<string, NativeParcelAsset | null>();
const measure: NativeParcelMeasure = (use, seed) => {
  const key = `${use}/${seed}`;
  if (!assets.has(key)) assets.set(key, measureOrganicDistrictNative(use, seed));
  return assets.get(key)!;
};

const cities = new Map<string, StreetCity>();
function cityOf(seed: string): StreetCity {
  const cached = cities.get(seed);
  if (cached) return cached;
  const result = buildStreetCity(seed, measure);
  if ('status' in result) throw new Error(`${seed}: ${result.reason}`);
  cities.set(seed, result);
  return result;
}

function preparation(feed: StreetCityChunkSource, key: string): PreparoDeChunk {
  const { i, j } = feed.cells.get(key)!;
  const work = feed.prepare(i, j, key);
  for (;;) {
    const result = work.next();
    if (result.done) return result.value;
  }
}

function supportHits(chunk: Chunk, x: number, z: number): THREE.Intersection[] {
  const ray = new THREE.Raycaster(new THREE.Vector3(x, 15, z), new THREE.Vector3(0, -1, 0));
  return chunk.ownedBatches.flatMap(batch => {
    const ids = batch.userData['organicSupportIds'] as readonly number[];
    return ids.length ? ray.intersectObject(batch).filter(hit => ids.includes(hit.batchId!)) : [];
  });
}

interface Seg { readonly a: { x: number; z: number }; readonly b: { x: number; z: number } }

function distanceToSegment(p: { x: number; z: number }, { a, b }: Seg): number {
  const dx = b.x - a.x, dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.z - a.z - t * dz);
}

function ringSegs(ring: readonly StreetPointCm[]): Seg[] {
  return ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length];
    return { a: { x: a.x / 100, z: a.z / 100 }, b: { x: b.x / 100, z: b.z / 100 } };
  }).filter(({ a, b }) => Math.hypot(b.x - a.x, b.z - a.z) > 1e-6);
}

function acrossMid({ a, b }: Seg, side: number): { x: number; z: number } {
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  return { x: (a.x + b.x) / 2 - side * 0.05 * (b.z - a.z) / length, z: (a.z + b.z) / 2 + side * 0.05 * (b.x - a.x) / length };
}

function boundariesNear(feed: StreetCityChunkSource, seg: Seg): readonly DistrictElevationBoundary[] {
  const mid = { x: (seg.a.x + seg.b.x) / 2, z: (seg.a.z + seg.b.z) / 2 };
  const cell = districtCellAt(mid);
  return feed.physical.cellBoundaries[`${cell.i},${cell.j}`] ?? [];
}

describe('street city chunk source', () => {
  it('blocks developed faces at the back of the sidewalk and leaves the roundabout open', () => {
    const city = cityOf(MAIN_SEEDS[2]);
    const feed = new StreetCityChunkSource(graphics, city);
    const normal = new THREE.Vector2();
    const developed = new Set(city.parcels.lots.map(lot => lot.faceId));
    const edge = city.geometry.faces.filter(face => developed.has(face.id))
      .flatMap(face => ringSegs(face.outer))
      .find(seg => {
        if (Math.hypot(seg.b.x - seg.a.x, seg.b.z - seg.a.z) < 8) return false;
        const outside = acrossMid(seg, -20);
        return sampleOrganicDistrictSurface(feed.physical, outside.x, outside.z)?.kind === 'sidewalk';
      })!;
    const sidewalk = acrossMid(edge, -20);
    expect(feed.collideLotBoundary(new THREE.Vector2(sidewalk.x, sidewalk.z), 0.6, normal)).toBeNull();
    const inside = acrossMid(edge, 8);
    const probe = new THREE.Vector2(inside.x, inside.z);
    expect(feed.collideLotBoundary(probe, 0.6, normal)).toBe(normal);
    expect(distanceToSegment({ x: probe.x, z: probe.y }, edge)).toBeCloseTo(0.6, 5);
    expect(normal.dot(new THREE.Vector2(sidewalk.x - inside.x, sidewalk.z - inside.z))).toBeGreaterThan(0);
    const { x, z } = city.network.features.roundabout.center;
    expect(feed.collideLotBoundary(probe.set(x / 100, z / 100), 1.2, normal)).toBeNull();
  });

  it('uses the lot surface as the lawn and carries the existing accesses to the public walk', () => {
    const region = buildStreetRegion('00000000000000000000000000000014', measure);
    if ('status' in region) throw new Error(region.reason);
    const { city } = region;
    const feed = new StreetCityChunkSource(graphics, city);
    const yards = city.parcels.placements.filter(({ recipeId }) => recipeId.includes('/yard-'));
    expect(yards.length).toBeGreaterThan(0);
    const villas = yards.filter(({ recipeId }) => recipeId.includes('/yard-villa-'));
    expect(villas.map(({ lotId }) => lotId)).toEqual(jasmine.arrayContaining(['F57:1:1', 'F139:0:6']));
    expect(new Set(villas.map(({ lotId }) => lotId.split(':')[0])).size).toBeGreaterThan(1);
    for (const villa of villas) {
      const asset = measure(villa.use, villa.seed)!;
      const occupied = asset.colliders.reduce((area, box) => area + (box.maxX - box.minX) * (box.maxZ - box.minZ), 0);
      const plot = (asset.bounds.maxX - asset.bounds.minX) * (asset.bounds.maxZ - asset.bounds.minZ);
      expect(asset.colliders.length).toBe(2);
      expect(occupied / plot).withContext(villa.lotId).toBeGreaterThan(0.55);
      const [face, run, slot] = villa.lotId.split(':');
      for (const neighbour of [Number(slot) - 1, Number(slot) + 3]) {
        const row = city.parcels.placements.find(({ lotId }) => lotId === `${face}:${run}:${neighbour}`);
        expect(row?.recipeId).withContext(villa.lotId).toContain('/row-');
      }
    }
    const yardIds = new Set(yards.map(({ lotId }) => lotId));
    const surfaces = feed.physical.surfaces.filter(({ id }) => yardIds.has(id.slice(0, id.lastIndexOf('/'))));
    expect(new Set(surfaces.map(({ id }) => id.slice(0, id.lastIndexOf('/'))))).toEqual(yardIds);
    expect(surfaces.every(({ finish, y }) => finish === 'grass' && y === SIDEWALK_H)).toBeTrue();

    const builds = new Map<string, PreparoDeChunk>();
    for (const { id, use, seed, xCm, zCm, yaw } of yards) {
      const pose = { x: xCm / 100, y: SIDEWALK_H, z: zCm / 100, yaw };
      const { i, j } = districtCellAt(pose);
      const key = `${i},${j}`;
      if (!builds.has(key)) builds.set(key, preparation(feed, key));
      const native = materializeOrganicDistrictNative(use, seed, pose)!;
      expect(native.parts.some(part => part.key === 'pilotGrass')).withContext(id).toBeFalse();
      const paths = native.parts.filter(part => part.key === 'pilotPave');
      expect(paths.length).withContext(id).toBeGreaterThan(0);
      for (const path of paths) {
        const inner = new THREE.Vector3(0, 0, -0.5).applyMatrix4(path.matrix).sub(new THREE.Vector3(i * CONFIG.CHUNK, 0, j * CONFIG.CHUNK));
        const access = builds.get(key)!.bk.b.get('pilotPave')!.find(({ geo, matrix }) =>
          geo === path.geo && new THREE.Vector3(0, 0, -0.5).applyMatrix4(matrix).distanceTo(inner) < 1e-6);
        expect(access).withContext(id).toBeDefined();
        if (!access) continue;
        for (const side of [-0.5, 0.5]) {
          const end = new THREE.Vector3(side, 0, 0.5).applyMatrix4(access.matrix);
          const surface = sampleOrganicDistrictSurface(feed.physical, end.x + i * CONFIG.CHUNK, end.z + j * CONFIG.CHUNK);
          expect(surface?.kind).withContext(id).toBe('sidewalk');
        }
      }
    }
  });

  it('landscapes the actual roundabout center, adjacent island and raised medians', () => {
    const city = cityOf(MAIN_SEEDS[0]);
    const feed = new StreetCityChunkSource(graphics, city);
    const medians = city.geometry.surfaces.filter(surface => surface.kind === 'median' && !isMedianStub(surface));
    const plantings = streetLandscaping(city, medians);
    const center = city.network.features.roundabout.center;
    const adjacent = city.geometry.surfaces.find(surface => surface.kind === 'island')!;
    const grass = feed.physical.surfaces.filter(surface => surface.finish === 'grass');
    const adjacentGrass = grass.filter(surface => surface.id.startsWith(`${adjacent.id}/`));
    expect(plantings.filter(planting => planting.kind === 'fountain').map(planting => planting.at)).toEqual([center]);
    expect(plantings.some(planting => planting.kind === 'medianShrub')).toBeTrue();
    expect(plantings.some(({ kind, at }) => kind === 'shrub'
      && adjacentGrass.some(surface => organicSurfaceContains(surface, at.x / 100, at.z / 100)))).toBeTrue();
    for (const { at, clearanceCm } of plantings) {
      for (const dx of [-clearanceCm, 0, clearanceCm]) {
        for (const dz of [-clearanceCm, 0, clearanceCm]) {
          expect(grass.some(surface => organicSurfaceContains(surface, (at.x + dx) / 100, (at.z + dz) / 100))).toBeTrue();
        }
      }
    }
    const { i, j } = districtCellAt({ x: center.x / 100, z: center.z / 100 });
    const { bk } = preparation(feed, `${i},${j}`);
    const x = center.x / 100 - i * CONFIG.CHUNK, z = center.z / 100 - j * CONFIG.CHUNK;
    expect(bk.b.get('parkWater')?.some(({ matrix }) => matrix.elements[12] === x && matrix.elements[14] === z)).toBeTrue();
    expect(bk.solids.some(solid => solid.x === x && solid.z === z && solid.hw === 2.5)).toBeTrue();
  });

  for (const { seed, kind, material, radius } of [
    { seed: '22222222222222222222222222222222', kind: 'statue', material: 'patina', radius: 2.2 },
    { seed: MAIN_SEEDS[2], kind: 'landmarkTree', material: 'pilotBark', radius: 0.33 },
  ] as const) {
    it(`mounts a ${kind} as the only centerpiece for its seed`, () => {
      const city = cityOf(seed);
      const center = city.network.features.roundabout.center;
      const atCenter = streetLandscaping(city, []).filter(({ at }) => at.x === center.x && at.z === center.z);
      expect(atCenter.map(planting => planting.kind)).toEqual([kind]);
      const feed = new StreetCityChunkSource(graphics, city);
      const { i, j } = districtCellAt({ x: center.x / 100, z: center.z / 100 });
      const { bk } = preparation(feed, `${i},${j}`);
      const x = center.x / 100 - i * CONFIG.CHUNK, z = center.z / 100 - j * CONFIG.CHUNK;
      expect(bk.b.get(material)?.some(({ matrix }) => matrix.elements[12] === x && matrix.elements[14] === z)).toBeTrue();
      expect(bk.solids.some(solid => solid.x === x && solid.z === z && solid.hw === radius)).toBeTrue();
    });
  }

  for (const { seed, kind } of [
    { seed: MAIN_SEEDS[2], kind: 'medianTree' },
    { seed: '77777777777777777777777777777777', kind: 'medianRoundTree' },
    { seed: MAIN_SEEDS[0], kind: 'medianShrub' },
  ] as const) {
    it(`uses ${kind} along the entire boulevard`, () => {
      const city = cityOf(seed);
      const medians = city.geometry.surfaces.filter(surface => surface.kind === 'median' && !isMedianStub(surface));
      const plantings = streetLandscaping(city, medians);
      expect(medians.length).toBeGreaterThan(1);
      for (const median of medians) {
        const plants = plantings.filter(({ at }) => strictlyInside([at], median.outer));
        const main = plants.filter(plant => plant.kind !== 'shrub');
        expect([...new Set(main.map(plant => plant.kind))]).withContext(median.id).toEqual([kind]);
        if (kind === 'medianShrub') {
          expect(plants).toEqual(main);
          expect(main.length).toBeGreaterThan(1);
        }
        for (const { at, clearanceCm } of plants) {
          for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4;
            expect(strictlyInside([{ x: at.x + Math.cos(a) * clearanceCm, z: at.z + Math.sin(a) * clearanceCm }], median.outer))
              .withContext(median.id).toBeTrue();
          }
        }
      }
    });
  }

  it('distributes all three planting styles across the default region', () => {
    const region = buildStreetRegion(MAIN_SEEDS[2], measure);
    if ('status' in region) throw new Error(region.reason);
    const { city } = region;
    const medians = city.geometry.surfaces.filter(surface => surface.kind === 'median' && !isMedianStub(surface));
    const plantings = streetLandscaping(city, medians).filter(plant => plant.kind.startsWith('median'));
    const edges = new Map(city.network.edges.map(edge => [edge.id, edge]));
    const styles = new Map<string, string>();
    for (const median of medians) {
      const stroke = edges.get(median.ownerId)!.strokeId;
      const kinds = [...new Set(plantings.filter(({ at }) => strictlyInside([at], median.outer)).map(({ kind }) => kind))];
      expect(kinds.length).withContext(median.id).toBe(1);
      expect(styles.get(stroke) ?? kinds[0]).withContext(stroke).toBe(kinds[0]);
      styles.set(stroke, kinds[0]);
    }
    expect([...new Set(styles.values())].sort()).toEqual(['medianRoundTree', 'medianShrub', 'medianTree']);
  });

  for (const seed of MAIN_SEEDS) {
    it(`raises sidewalks and grass medians behind guarded steps on ${seed}`, () => {
      const city = cityOf(seed);
      const feed = new StreetCityChunkSource(graphics, city);
      const { physical } = feed;
      const level = (p: { x: number; z: number }): number => sampleOrganicDistrictSurface(physical, p.x, p.z)?.y ?? 0;
      const [frame] = physical.coverage;
      const inside = ({ x, z }: { x: number; z: number }): boolean => x > frame.minX && x < frame.maxX && z > frame.minZ && z < frame.maxZ;
      const kindOf = (p: { x: number; z: number }): string => `${sampleOrganicDistrictSurface(physical, p.x, p.z)?.kind}`;
      expect(physical.boundaries.length).toBeGreaterThan(0);
      for (const { start, end } of physical.boundaries) {
        const seg = { a: start, b: end };
        expect(level(acrossMid(seg, 1))).withContext(`${start.x},${start.z}`).toBeGreaterThan(level(acrossMid(seg, -1)));
      }
      const rings = [
        ...city.geometry.surfaces.filter(surface => surface.kind !== 'cap' || !surface.id.includes(':cap:')).flatMap(surface => [surface.outer, ...surface.holes]),
        ...city.parcels.openSpaces.flatMap(({ outer, holes }) => [outer, ...holes]),
        ...city.parcels.lots.map(({ outer }) => outer),
      ];
      const unguarded: string[] = [];
      for (const seg of rings.flatMap(ringSegs)) {
        const [one, two] = [acrossMid(seg, 1), acrossMid(seg, -1)];
        if (!inside(one) || !inside(two) || Math.abs(level(one) - level(two)) < 1e-6) continue;
        const mid = { x: (seg.a.x + seg.b.x) / 2, z: (seg.a.z + seg.b.z) / 2 };
        if (!boundariesNear(feed, seg).some(boundary => distanceToSegment(mid, { a: boundary.start, b: boundary.end }) < 1e-3)) {
          unguarded.push(`${mid.x.toFixed(2)},${mid.z.toFixed(2)}:${kindOf(one)}/${kindOf(two)}`);
        }
      }
      expect(unguarded).withContext(`${seed} ${unguarded.join(" ")}`).toEqual([]);
    });
  }

  it('raises medians from the data-derived length and keeps stubs on asphalt', () => {
    let stubs = 0, raised = 0;
    for (const seed of MAIN_SEEDS) {
      const city = cityOf(seed);
      const feed = new StreetCityChunkSource(graphics, city);
      const stubSegs: Seg[] = [];
      for (const surface of city.geometry.surfaces.filter(({ kind }) => kind === 'median')) {
        const triangle = feed.physical.surfaces.find(({ id }) => id.startsWith(`${surface.id}/`))!;
        if (isMedianStub(surface)) {
          stubs++;
          stubSegs.push(...ringSegs(surface.outer));
          expect(triangle.y).withContext(surface.id).toBe(0);
          expect(triangle.finish).withContext(surface.id).toBe('asphalt');
        } else {
          raised++;
          expect(triangle.y).withContext(surface.id).toBe(SIDEWALK_H);
          expect(triangle.finish).withContext(surface.id).toBe('grass');
        }
      }
      for (const { start, end } of feed.physical.boundaries) {
        const mid = { x: (start.x + end.x) / 2, z: (start.z + end.z) / 2 };
        expect(stubSegs.some(seg => distanceToSegment(mid, seg) < 1e-3)).withContext(`${seed} ${mid.x},${mid.z}`).toBeFalse();
      }
    }
    expect(stubs).toBeGreaterThan(0);
    expect(raised).toBeGreaterThan(0);
  });

  for (const seed of MAIN_SEEDS) {
    it(`paints only lane separators supported by the road layout on ${seed}`, () => {
      const city = cityOf(seed);
      const feed = new StreetCityChunkSource(graphics, city);
      const edges = new Map(city.network.edges.map(edge => [edge.id, edge]));
      const strips = new Map(city.geometry.surfaces.filter(surface => surface.kind === 'carriageway')
        .map(surface => [surface.id, edges.get(surface.ownerId)!]));
      const classes = new Set<string>();
      const invalid: string[] = [];
      for (const [key, { i, j }] of feed.cells) {
        const prep = preparation(feed, key);
        const carriageways = (feed.physical.cellSurfaces[key] ?? []).flatMap(surface => {
          const edge = strips.get(surface.id.slice(0, surface.id.lastIndexOf('/')));
          return edge ? [{ surface, edge }] : [];
        });
        for (const paint of ['pilotPaintYellow', 'pilotPaintLane']) {
          for (const { geo } of prep.bk.b.get(paint) ?? []) {
            const vertices = geo.getAttribute('position'), index = geo.getIndex()!;
            for (let t = 0; t < index.count; t += 3) {
              const verticesOfTriangle = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
              const x = i * CONFIG.CHUNK + verticesOfTriangle.reduce((sum, vertex) => sum + vertices.getX(vertex), 0) / 3;
              const z = j * CONFIG.CHUNK + verticesOfTriangle.reduce((sum, vertex) => sum + vertices.getZ(vertex), 0) / 3;
              const edge = carriageways.find(({ surface }) => organicSurfaceContains(surface, x, z))?.edge;
              const valid = edge && !edge.oneWay && (paint === 'pilotPaintYellow'
                ? edge.class === 'P2' || edge.class === 'P3' : edge.class === 'P3' || edge.class === 'P4');
              if (valid) classes.add(`${paint}:${edge.class}`);
              else invalid.push(`${paint} ${edge?.id ?? ''} (${x}, ${z})`);
            }
          }
        }
        for (const geo of prep.organic!.ownedGeos) geo.dispose();
      }
      expect(invalid.slice(0, 10)).toEqual([]);
      expect([...classes].sort()).toEqual(['pilotPaintLane:P3', 'pilotPaintLane:P4', 'pilotPaintYellow:P2', 'pilotPaintYellow:P3']);
    });

    it(`tiles each cell of ${seed} exactly once`, () => {
      const feed = new StreetCityChunkSource(graphics, cityOf(seed));
      const gaps: string[] = [];
      for (const [key, { i, j }] of feed.cells) {
        const { surfaces } = feed.inspect(i, j)!;
        let area = 0;
        for (const [index, surface] of surfaces.entries()) {
          const ring = surface.points ?? districtRectangle(surface.bounds);
          area += districtPolygonArea(ring);
          expect(surfaces.slice(index + 1).some(other => intersects(surface.bounds, other.bounds)
            && intersectDistrictPolygons(ring, other.points ?? districtRectangle(other.bounds)).length > 0)).withContext(`${key} ${surface.id}`).toBeFalse();
        }
        if (Math.abs(area - CONFIG.CHUNK ** 2) > 1e-6) gaps.push(`${key}: ${area - CONFIG.CHUNK ** 2}`);
      }
      expect(gaps).withContext(seed).toEqual([]);
    });
  }

  describe('mounted', () => {
    let feed: StreetCityChunkSource;
    let scene: THREE.Scene;
    let mesh: ChunkMesh;
    let stream: ChunkStreaming;

    beforeEach(() => {
      feed = new StreetCityChunkSource(graphics, cityOf(MAIN_SEEDS[0]));
      scene = new THREE.Scene();
      mesh = new ChunkMesh(graphics, []);
      mesh.setScene(scene);
      const state = { quality: () => 'HIGH', forceRebuild: () => 0 } as unknown as GameStateService;
      stream = new ChunkStreaming(state, mesh, [], [], (i, j, key) => feed.prepare(i, j, key));
      stream.setScene(scene);
      stream.setOrganicPreview(feed);
    });

    afterEach(() => stream.reset());

    it('blocks every raised median edge and leaves junctions open', () => {
      const city = cityOf(MAIN_SEEDS[0]);
      for (const [key] of feed.cells) stream.chunks.set(key, mesh.montarChunk(preparation(feed, key)));
      const collision = new CityCollision(stream, new Signals(graphics), graphics);
      const position = new THREE.Vector2(), normal = new THREE.Vector2();
      for (const median of city.geometry.surfaces.filter(surface => surface.kind === 'median')) {
        for (const { a, b } of ringSegs(median.outer)) {
          position.set((a.x + b.x) / 2, (a.z + b.z) / 2);
          const hit = collision.collideBuildings(position, 0.12, normal);
          expect(hit !== null).withContext(median.id).toBe(!isMedianStub(median));
        }
      }
      for (const { id, x, z } of city.network.nodes) {
        if (sampleOrganicDistrictSurface(feed.physical, x / 100, z / 100)?.kind !== 'junction') continue;
        expect(collision.collideBuildings(position.set(x / 100, z / 100), 0.8, normal)).withContext(id).toBeNull();
      }
    });

    it('mounts support under every sampled surface at its grade', () => {
      for (const [key, { i, j }] of feed.cells) {
        const { surfaces } = feed.inspect(i, j)!;
        const chunk = mesh.montarChunk(preparation(feed, key));
        stream.chunks.set(key, chunk);
        for (const surface of surfaces.filter((_, index) => index % 6 === 0)) {
          const ring = surface.points ?? districtRectangle(surface.bounds);
          const pivot = ring.reduce((p, q) => ({ x: p.x + q.x / ring.length, z: p.z + q.z / ring.length }), { x: 0, z: 0 });
          const x = 0.93 * pivot.x + 0.07 * ring[1].x;
          const z = 0.93 * pivot.z + 0.07 * ring[1].z;
          const hits = supportHits(chunk, x, z);
          expect(hits.length).withContext(`${key} ${surface.id}`).toBeGreaterThan(0);
          expect(hits[0]?.point.y).withContext(`${key} ${surface.id}`).toBeCloseTo(organicSurfaceY(surface, x, z), 5);
        }
      }
    });

    it('gives every building solid the yaw of its placement', () => {
      const { parcels } = cityOf(MAIN_SEEDS[0]);
      const byId = new Map(parcels.placements.map(placement => [placement.id, placement]));
      let skewed = 0;
      for (const [key, { i, j }] of feed.cells) {
        const { ownedAssetIds } = feed.inspect(i, j)!;
        const solids = preparation(feed, key).bk.solids;
        const expected = ownedAssetIds.flatMap(id => {
          const placement = byId.get(id)!;
          const pose = { x: placement.xCm / 100, y: 0, z: placement.zCm / 100, yaw: placement.yaw };
          return orientNativeColliders(measure(placement.use, placement.seed)!.colliders, pose);
        });
        for (const solid of expected) {
          const local = { ...solid, x: solid.x - i * CONFIG.CHUNK, z: solid.z - j * CONFIG.CHUNK };
          expect(solids).withContext(key).toContain(jasmine.objectContaining(local));
        }
        skewed += expected.filter(solid => Math.abs(Math.sin(2 * solid.yaw)) > 0.2).length;
      }
      expect(skewed).toBeGreaterThan(0);
    });

    it('keeps a chunk invisible until every owner is resident', () => {
      const pair = [...feed.cells].map(([key, cell]) => ({ key, cell, ownerKey: feed.ownerKeys(key)[0] }))
        .find(({ ownerKey }) => ownerKey !== undefined)!;
      expect(pair).toBeDefined();
      const owner = feed.cells.get(pair.ownerKey)!;
      const x = (pair.cell.i + 2 * Math.sign(pair.cell.i - owner.i)) * CONFIG.CHUNK;
      const z = (pair.cell.j + 2 * Math.sign(pair.cell.j - owner.j)) * CONFIG.CHUNK;
      for (let i = 0; i < 160; i++) stream.update(x, z);
      for (const [key, chunk] of stream.chunks) {
        if (chunk.group.visible) expect(feed.ownerKeys(key).every(ownerKey => stream.chunks.has(ownerKey))).withContext(key).toBeTrue();
      }
      expect(stream.chunks.get(pair.key)?.group.visible).toBeTrue();
      expect(stream.chunks.get(pair.ownerKey)).toBeDefined();
    });
  });

  it('prepares identical geometry and solids for the same seed', () => {
    const [seed] = MAIN_SEEDS;
    const first = new StreetCityChunkSource(graphics, cityOf(seed)), second = new StreetCityChunkSource(graphics, buildAgain(seed));
    const signature = (feed: StreetCityChunkSource, key: string): unknown => {
      const prep = preparation(feed, key);
      return [prep.bk.solids, prep.organic!.ownedGeos.map(geo => Array.from(geo.getAttribute('position').array))];
    };
    expect(first.cells.size).toBe(second.cells.size);
    for (const [key, { i, j }] of first.cells) {
      expect(first.inspect(i, j)).toEqual(second.inspect(i, j));
      expect(signature(first, key)).toEqual(signature(second, key));
    }
  });

  it('matches the reference geometry and colliders for the default city', () => {
    const feed = new StreetCityChunkSource(graphics, cityOf(MAIN_SEEDS[0]));
    let hash = 0x811c9dc5;
    const words = new Uint32Array(2), wide = new Float64Array(words.buffer);
    const mix = (n: number): void => {
      hash = Math.imul(hash ^ n, 0x01000193) >>> 0;
    };
    const num = (n: number): void => {
      wide[0] = n;
      mix(words[0]!);
      mix(words[1]!);
    };
    const text = (s: string): void => {
      for (let k = 0; k < s.length; k++) mix(s.charCodeAt(k));
    };
    const geoHash = new WeakMap<THREE.BufferGeometry, number>();
    const geometry = (geo: THREE.BufferGeometry): void => {
      let h = geoHash.get(geo);
      if (h === undefined) {
        const outer = hash;
        hash = 0x811c9dc5;
        for (const v of geo.getAttribute('position').array) num(v);
        for (const v of geo.index?.array ?? []) mix(v);
        h = hash;
        hash = outer;
        geoHash.set(geo, h);
      }
      mix(h);
    };
    for (const key of [...feed.cells.keys()].sort()) {
      const prep = preparation(feed, key);
      text(key);
      for (const geo of prep.organic!.ownedGeos) geometry(geo);
      for (const [material, entries] of prep.bk.b) {
        text(material);
        for (const entry of entries) {
          geometry(entry.geo);
          for (const v of entry.matrix.elements) num(v);
          text(JSON.stringify([entry.layer, entry.color, entry.surface, entry.uvRect, entry.uvRectTop, entry.uvScale, entry.autoUV, entry.tag]));
        }
      }
      text(JSON.stringify(prep.bk.solids));
      text(JSON.stringify(prep.bk.seats.map(({ brk, ...seat }) => seat)));
    }
    expect(hash.toString(16)).toBe('dd5d2a39');
  });
});

function buildAgain(seed: string): StreetCity {
  const result = buildStreetCity(seed, measureOrganicDistrictNative);
  if ('status' in result) throw new Error(`${seed}: ${result.reason}`);
  return result;
}
