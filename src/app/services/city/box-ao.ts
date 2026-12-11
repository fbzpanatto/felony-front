import * as THREE from 'three';

export const BOX_AO = { bottom: 0.60, side: 1.0, top: 1.0, groundBase: 0.62, groundRange: 4 } as const;

export function faceAO(ny: number): number {
  if (ny < -0.5) return BOX_AO.bottom;
  if (ny > 0.5) return BOX_AO.top;
  return BOX_AO.side;
}

export function groundAO(y: number): number {
  return BOX_AO.groundBase + (1 - BOX_AO.groundBase) * THREE.MathUtils.smoothstep(y, 0, BOX_AO.groundRange);
}

export function isAoBatch(key: string): boolean {
  return key === 'facade' || key.startsWith('paint_');
}
