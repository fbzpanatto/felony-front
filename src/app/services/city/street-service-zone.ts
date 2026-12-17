import type { ServiceZone } from '../city.service';

export const SERVICE_ZONE_R = 6.5;

export interface StreetServiceSpot {
  readonly type: ServiceZone['type'];
  readonly y?: number;
  x: number;
  z: number;
  yaw: number;
  readonly chunk?: { readonly cx: number; readonly cy: number };
}

export function streetServiceAt(spots: readonly StreetServiceSpot[], x: number, z: number, height: number) {
  return spots.find(s => Math.abs((s.y ?? 0) - height) <= 1.5 && Math.hypot(s.x - x, s.z - z) < SERVICE_ZONE_R);
}
