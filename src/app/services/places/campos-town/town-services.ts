import type { StreetServiceSpot } from '../../city/street-services';

export const CAMPOS_HOME = { type: 'home', x: 6056.475, y: 979.605, z: -47720.211, yaw: 2.590357, grade: .0057 } as const;
export const CAMPOS_SERVICES: readonly (StreetServiceSpot & { y: number; grade: number })[] = [
  CAMPOS_HOME,
  { type: 'repair', chunk: { cx: 100, cy: -600 }, x: 7828.731, y: 969.883, z: -48093.652, yaw: -2.68733, grade: -.02121 },
  { type: 'safe', chunk: { cx: 87, cy: -613 }, x: 7157.396, y: 974.94, z: -48690.265, yaw: -3.05745, grade: -.06426 },
];

export function camposRespawn(chunk: { cx: number; cy: number } | null) {
  return chunk && CAMPOS_SERVICES.find(s => s.chunk?.cx === chunk.cx && s.chunk.cy === chunk.cy);
}
