import { Sphere, type Intersection, type Material, type Raycaster, type Vector2 } from 'three';
import type { ArtworkKind, CollectibleItem } from '../../models/collectibles';
import type { Chunk } from '../city/chunk-mesh';
import { CINEMA_ATLAS } from '../graphics/cinema-posters';
import { MURAL_GRID } from '../graphics/mural-art';

export type ArtworkChunk = Pick<Chunk, 'group' | 'ownedBatches'>;
type ArtworkHit = { item: CollectibleItem; distance: number };

export function artworkAtUv(kind: ArtworkKind, uv: Vector2): CollectibleItem | null {
  const { columns, height, billboardHeight, films } = CINEMA_ATLAS;
  const cols = kind === 'cinema' ? columns : MURAL_GRID;
  const column = Math.floor(uv.x * cols);
  const row = Math.floor((1 - uv.y) * (kind === 'cinema' ? height / billboardHeight : MURAL_GRID));
  const total = kind === 'cinema' ? films : MURAL_GRID ** 2;
  const index = row * cols + column;
  return column >= 0 && column < cols && index >= 0 && index < total
    ? { kind, id: String(index) }
    : null;
}

export function pickCityArtwork(
  raycaster: Raycaster,
  chunks: () => Iterable<ArtworkChunk>,
  cinema: Material,
  mural: Material,
): ArtworkHit | null {
  const hits: Intersection[] = [];
  const bounds = new Sphere();
  let nearest: ArtworkHit | null = null;
  for (const chunk of chunks()) {
    if (!chunk.group.visible) continue;
    for (const batch of chunk.ownedBatches) {
      const kind = batch.material === cinema ? 'cinema' : batch.material === mural ? 'mural' : null;
      if (!kind || !batch.visible || !batch.material.visible) continue;
      if (batch.boundingSphere && !raycaster.ray.intersectsSphere(bounds.copy(batch.boundingSphere).applyMatrix4(batch.matrixWorld))) continue;
      hits.length = 0;
      for (const hit of raycaster.intersectObject(batch, false, hits)) {
        if (!hit.uv || (nearest && hit.distance >= nearest.distance)) break;
        const item = artworkAtUv(kind, hit.uv);
        if (item) nearest = { item, distance: hit.distance };
      }
    }
  }
  if (!nearest) return null;

  const far = raycaster.far;
  raycaster.far = nearest.distance - 0.002;
  try {
    for (const chunk of chunks()) {
      if (!chunk.group.visible) continue;
      for (const batch of chunk.ownedBatches) {
        const mat = batch.material;
        if (!batch.visible || Array.isArray(mat) || !mat.visible || mat.transparent || mat.alphaTest > 0) continue;
        if (batch.boundingSphere) {
          bounds.copy(batch.boundingSphere).applyMatrix4(batch.matrixWorld);
          if (!raycaster.ray.intersectsSphere(bounds) || bounds.distanceToPoint(raycaster.ray.origin) > raycaster.far) continue;
        }
        hits.length = 0;
        if (raycaster.intersectObject(batch, false, hits).length) return null;
      }
    }
    return nearest;
  } finally {
    raycaster.far = far;
  }
}
