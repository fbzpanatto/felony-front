import { stickerBrandIndex } from './traffic-brands';
import type { VehicleType } from './types';
import { SEMI_LIVERIES, type SemiLivery } from './vehicle-liveries';

export type CollectibleKind = 'sticker';
export interface CollectibleItem { kind: CollectibleKind; id: string }

export function stickerImage(brand: SemiLivery): string {
  return `hud/truck-campaigns/${brand.id}.webp`;
}

export function truckStickerBrand(type: VehicleType, liveryId: number) {
  const index = stickerBrandIndex(type, liveryId);
  return index === undefined ? undefined : SEMI_LIVERIES[index];
}
