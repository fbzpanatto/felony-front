import { MathUtils, type Color } from 'three';

export function grove(x: number, z: number) {
  return .5 + .28 * Math.sin(x / 73 + z / 107) + .22 * Math.cos(x / 59 - z / 81);
}

export function townGrass(color: Color, x: number, z: number, distance: number, slope: number) {
  if (z >= 0 || distance <= 0) return;
  const weight = MathUtils.smoothstep(-z, 0, 100) * (1 - MathUtils.smoothstep(slope, .28, .62));
  const wood = grove(x,z) * MathUtils.smoothstep(distance, 5, 19);
  const patch = .5 + .26 * Math.sin(x / 7 + z / 13) + .24 * Math.cos(x / 17 - z / 5);
  const straw = patch * (1 - wood);
  color.r *= 1 + weight * (.34 * straw - .32 * wood);
  color.g *= 1 + weight * (.045 * patch - .26 * wood);
  color.b *= 1 - weight * (.17 * straw + .11 * wood);
}
