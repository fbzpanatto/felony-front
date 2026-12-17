import { STREET_CONFIG } from './street-config';
import { lateralRoadOffset } from './road-profile';
import type { RegionCoord } from './regional-plan';

export interface DistrictPoint { readonly x: number; readonly z: number }
export interface DistrictBounds { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }

export const DISTRICT_ELBOW_RADIUS = 15;

export const DISTRICT_SIDES = [
  { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }, { x: 0, z: -1 },
] as const;

export function offsetPoint(point: DistrictPoint, direction: DistrictPoint, distance: number): DistrictPoint {
  return { x: (point.x + direction.x * distance) || 0, z: (point.z + direction.z * distance) || 0 };
}

export function framePoint(point: DistrictPoint, direction: DistrictPoint, along: number, side: number): DistrictPoint {
  return offsetPoint(offsetPoint(point, direction, along), lateralRoadOffset(direction, 1), side);
}

export function boundsFrom(a: DistrictPoint, b: DistrictPoint, padding = 0): DistrictBounds {
  return { minX: Math.min(a.x, b.x) - padding, maxX: Math.max(a.x, b.x) + padding,
    minZ: Math.min(a.z, b.z) - padding, maxZ: Math.max(a.z, b.z) + padding };
}

export function frameBounds(point: DistrictPoint, direction: DistrictPoint, from: number, to: number,
  minSide: number, maxSide: number): DistrictBounds {
  return boundsFrom(framePoint(point, direction, from, minSide), framePoint(point, direction, to, maxSide));
}

export function dot(a: DistrictPoint, b: DistrictPoint): number { return a.x * b.x + a.z * b.z; }
export function cross(a: DistrictPoint, b: DistrictPoint): number { return a.x * b.z - a.z * b.x; }

export function intersects(a: DistrictBounds, b: DistrictBounds): boolean {
  return a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ;
}

export function districtCellAt({ x, z }: DistrictPoint): RegionCoord {
  return { i: Math.round(x / STREET_CONFIG.CHUNK) || 0, j: Math.round(z / STREET_CONFIG.CHUNK) || 0 };
}

export function districtCellBounds({ i, j }: RegionCoord): DistrictBounds {
  const step = STREET_CONFIG.CHUNK;
  return { minX: (i - 0.5) * step, maxX: (i + 0.5) * step, minZ: (j - 0.5) * step, maxZ: (j + 0.5) * step };
}

export function districtCellsFor(bounds: DistrictBounds): readonly RegionCoord[] {
  const step = STREET_CONFIG.CHUNK;
  const min = districtCellAt({ x: bounds.minX, z: bounds.minZ });
  const maxI = Math.ceil(bounds.maxX / step - 0.5) || 0;
  const maxJ = Math.ceil(bounds.maxZ / step - 0.5) || 0;
  const cells: RegionCoord[] = [];
  for (let i = min.i; i <= maxI; i++) for (let j = min.j; j <= maxJ; j++) cells.push({ i, j });
  return cells;
}

export function clipDistrictBounds(bounds: DistrictBounds, cell: DistrictBounds): DistrictBounds | null {
  if (!intersects(bounds, cell)) return null;
  return { minX: Math.max(bounds.minX, cell.minX), maxX: Math.min(bounds.maxX, cell.maxX),
    minZ: Math.max(bounds.minZ, cell.minZ), maxZ: Math.min(bounds.maxZ, cell.maxZ) };
}

export function freezeDistrict<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) freezeDistrict(child);
    Object.freeze(value);
  }
  return value;
}
