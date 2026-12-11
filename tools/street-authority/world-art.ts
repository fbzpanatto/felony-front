import { Box3, Matrix4, Mesh, MeshBasicMaterial, Raycaster, Vector3, type BufferGeometry, type Intersection } from 'three';
import { CONFIG } from '../../src/app/models/constants';
import { CITY_TILE_RADIUS, TILE_DEPTH_M, TILE_WIDTH_M, tileKind } from '../../src/app/models/world-descriptor';
import { StreetCityChunkSource } from '../../src/app/services/city/organic-street-chunks';
import { artworkAtUv } from '../../src/app/services/game/pick-city-artwork';
import { CINEMA_POSTERS } from '../../src/app/services/graphics/cinema-posters';
import { MURAL_ART } from '../../src/app/services/graphics/mural-art';
import { NIGHT_CITY_BATCHES } from '../../src/app/services/graphics/pilot-night';
import { cityBatch } from '../../src/app/services/graphics/facade-lookup';
import { CornerAwningGeometry } from '../../src/app/services/graphics/corner-awning-geometry';
import { buildGeos } from '../../src/app/services/graphics/base-resources';
import { Foliage } from '../../src/app/services/graphics/foliage';
import type { GraphicsService } from '../../src/app/services/graphics.service';
import { getStreetTile } from './world';

type Point = Readonly<{ x: number; y: number; z: number }>;
type Kind = 'cinema' | 'mural';
type Hit = { item: { kind: Kind; id: string } | null; distance: number };
interface Surface { geometry: BufferGeometry; matrix: Matrix4; bounds: Box3; kind: Kind | null }

const tileMargin = 260; // StreetCityChunkSource includes neighboring tile overhangs in each chunk.
const maxRange = 128;
const transparent = new Set(['glass', 'glassStain', 'centralOfficeGlass', 'zone', 'pilotContact', 'foliage', 'foliageCard']);
const corner = new CornerAwningGeometry();
const geo: Record<string, BufferGeometry> = {};
buildGeos({ geo, foliage: new Foliage({ value: 0 }), bushVariants: 4 });
const graphics = {
  geo,
  cityBatch: (key: string) => cityBatch({ atlas: {} }, key),
  cornerSlab: corner.cornerSlab.bind(corner),
  cornerCurbArc: corner.cornerCurbArc.bind(corner),
} as unknown as GraphicsService;

function drain<T>(steps: Generator<void, T, void>): T {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

export function makeArtwork(seed: string): (origin: Point, direction: Point, distance: number) => Hit | null {
  const source = new StreetCityChunkSource(graphics, null, [], null, [], seed);
  const tiles = new Set<string>();
  const cache = new Map<string, Surface[]>();
  const caster = new Raycaster();
  const mesh = new Mesh(undefined, new MeshBasicMaterial());
  const hits: Intersection[] = [];

  function cover(minX: number, maxX: number, minZ: number, maxZ: number): void {
    const active = new Set<string>();
    for (let i = Math.round((minX - tileMargin) / TILE_WIDTH_M); i <= Math.round((maxX + tileMargin) / TILE_WIDTH_M); i++) {
      for (let j = Math.round((minZ - tileMargin) / TILE_DEPTH_M); j <= Math.round((maxZ + tileMargin) / TILE_DEPTH_M); j++) {
        if (tileKind(i, j) !== 'street-city') continue;
        const key = i + ',' + j;
        active.add(key);
        if (tiles.has(key)) continue;
        const city = getStreetTile(seed, i, j);
        if (!city) throw new Error('Organic City tile unavailable');
        drain(source.addTile(city));
        tiles.add(key);
      }
    }
    if (tiles.size <= 16) return;
    for (const key of tiles) {
      if (active.has(key)) continue;
      source.removeTile(key);
      tiles.delete(key);
    }
    cache.clear();
  }

  function surfaces(key: string): Surface[] {
    const cached = cache.get(key);
    if (cached) return cached;
    const cell = source.cells.get(key);
    if (!cell) return [];
    const { bk } = drain(source.prepare(cell.i, cell.j, key));
    const offset = new Matrix4().makeTranslation(cell.i * CONFIG.CHUNK, 0, cell.j * CONFIG.CHUNK);
    const result: Surface[] = [];
    for (const [material, entries] of bk.b) {
      if (transparent.has(material) || NIGHT_CITY_BATCHES.has(material) || /^pilotLeaf\d+$/.test(material)) continue;
      const kind = material === CINEMA_POSTERS ? 'cinema' : material === MURAL_ART ? 'mural' : null;
      for (const { geo, matrix: local } of entries) {
        if (!geo.boundingBox) geo.computeBoundingBox();
        const matrix = new Matrix4().multiplyMatrices(offset, local);
        result.push({ geometry: geo, matrix, bounds: geo.boundingBox!.clone().applyMatrix4(matrix), kind });
      }
    }
    if (cache.size >= 32) cache.delete(cache.keys().next().value!);
    cache.set(key, result);
    return result;
  }

  return (origin, direction, distance) => {
    if (![origin.x, origin.y, origin.z, direction.x, direction.y, direction.z, distance].every(Number.isFinite)
        || Math.abs(origin.x) > (CITY_TILE_RADIUS + 1) * TILE_WIDTH_M || Math.abs(origin.z) > (CITY_TILE_RADIUS + 1) * TILE_DEPTH_M
        || distance <= 0 || distance > maxRange) throw new Error('Invalid collection ray');
    caster.ray.origin.set(origin.x, origin.y, origin.z);
    caster.ray.direction.set(direction.x, direction.y, direction.z);
    if (caster.ray.direction.lengthSq() < 1e-10) throw new Error('Invalid collection direction');
    caster.ray.direction.normalize();
    caster.far = distance;
    const end = caster.ray.at(distance, new Vector3());
    const size = CONFIG.CHUNK;
    const x0 = Math.round(Math.min(origin.x, end.x) / size), x1 = Math.round(Math.max(origin.x, end.x) / size);
    const z0 = Math.round(Math.min(origin.z, end.z) / size), z1 = Math.round(Math.max(origin.z, end.z) / size);
    cover((x0 - 0.5) * size, (x1 + 0.5) * size, (z0 - 0.5) * size, (z1 + 0.5) * size);
    const cells = new Set<string>();
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const key = x + ',' + z;
      cells.add(key);
      for (const owner of source.ownerKeys(key)) cells.add(owner);
    }

    let nearest: Hit | null = null;
    for (const key of cells) for (const part of surfaces(key)) {
      if (!caster.ray.intersectsBox(part.bounds)) continue;
      mesh.geometry = part.geometry;
      mesh.matrixWorld.copy(part.matrix);
      hits.length = 0;
      mesh.raycast(caster, hits);
      for (const hit of hits) {
        if (hit.distance >= caster.far) continue;
        const item = part.kind && hit.uv && artworkAtUv(part.kind, hit.uv);
        nearest = { item: item && part.kind ? { kind: part.kind, id: item.id } : null, distance: hit.distance };
        caster.far = hit.distance;
      }
    }
    return nearest;
  };
}
