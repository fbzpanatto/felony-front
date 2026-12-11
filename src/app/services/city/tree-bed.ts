import type { Buckets } from './buckets';
import { SIDEWALK_H } from '../../models/city-levels';
import { LAWN_KEYS, type Lot } from './lot';

export function treeBed(bk: Buckets, x: number, z: number, width: number, depth: number, ground = SIDEWALK_H): number {
  bk.box('parkRock', x, ground + 0.025, z, width, 0.05, depth);
  bk.box('parkSoil', x, ground + 0.055, z, width - 0.18, 0.028, depth - 0.18);
  return ground + 0.069;
}

export function plantedGround(bk: Buckets, lot: Lot, x: number, z: number, ground: number): number {
  let surface: Lot['marks'][number] | undefined;
  for (const mark of lot.marks) {
    const { r, y } = mark;
    if (y >= (surface?.y ?? 0) && Math.abs(x - r.x) < r.sx / 2 && Math.abs(z - r.z) < r.sz / 2) surface = mark;
  }
  if (surface && (surface.c === 'green' || LAWN_KEYS.has(surface.k))) return ground;
  return treeBed(bk, x, z, 1.6, 1.6, Math.max(ground, surface?.y ?? ground));
}
