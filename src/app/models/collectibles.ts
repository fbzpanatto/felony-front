import type { VehicleType } from './types';
import { SEMI_LIVERIES, TRUCK_BRANDS, type SemiLivery } from './vehicle-liveries';

export type CollectibleKind = 'sticker' | 'cinema' | 'mural';
export type ArtworkKind = Exclude<CollectibleKind, 'sticker'>;
export interface CollectibleItem { kind: CollectibleKind; id: string }

export function stickerImage(brand: SemiLivery): string {
  return `hud/truck-campaigns/${brand.id}.webp`;
}

export function truckStickerBrand(type: VehicleType, liveryId: number) {
  if (type === 'truck') return SEMI_LIVERIES[TRUCK_BRANDS[liveryId]];
  return type === 'semi' ? SEMI_LIVERIES[liveryId] : undefined;
}
