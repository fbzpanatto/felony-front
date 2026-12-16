import { MathUtils } from 'three';

export const BANK_REACH = 26;

export function bankHeight(raw: number, road: number, edge: number, bed: number) {
  const relief = Math.abs(road - raw);
  const run = Math.min(BANK_REACH, 14 + 1.6 * relief);
  const shoulder = road - bed;
  const t = MathUtils.clamp((edge - 3) / (run - 3), 0, 1);
  const verge = MathUtils.lerp(t * t * (3 - 2 * t), t, MathUtils.smoothstep(relief, 6, 18) * MathUtils.smoothstep(edge, 5, 12));
  return MathUtils.lerp(shoulder, raw, verge);
}

export type Terrace = readonly [xCm: number, yCm: number, zCm: number, street: number, facingX: number, facingZ: number, reach?: number];

export const TERRACE_REACH = 16;

export function terraceHeight(terraces: readonly Terrace[] | undefined, x: number, z: number, ground: number) {
  if (!terraces) return ground;
  let closest = Infinity, height = ground;
  for (const site of terraces) {
    const d2 = (x - site[0] / 100) ** 2 + (z - site[2] / 100) ** 2;
    const reach = site[6] ?? TERRACE_REACH;
    if (d2 >= reach ** 2 || d2 >= closest) continue;
    closest = d2;
    height = MathUtils.lerp(site[1] / 100, ground, MathUtils.smoothstep(Math.sqrt(d2), 8, reach));
  }
  return height;
}
