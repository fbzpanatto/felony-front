import type { DistrictBounds } from '../../models/organic-district-geometry';
import type { DistrictSurface } from '../../models/organic-district-surfaces';
import type { RegionCoord } from '../../models/regional-plan';
import type { PreparoDeChunk } from './chunk-mesh';

export interface OrganicChunkInspection {
  readonly cell: RegionCoord;
  readonly bounds: DistrictBounds;
  readonly surfaces: readonly DistrictSurface[];
  readonly ownedAssetIds: readonly string[];
  readonly referencedAssetIds: readonly string[];
}

export interface OrganicChunkFeed {
  readonly cells: ReadonlyMap<string, RegionCoord>;
  ownerKeys(key: string): readonly string[];
  directOwnerKeys?(key: string): readonly string[];
  prepare(cx: number, cy: number, key: string): Generator<void, PreparoDeChunk, void>;
}
