import { Vehicle } from '../../models/vehicle';
import { DIRS } from '../../models/drive-math';

export function nearestDir(x: number, z: number): (typeof DIRS)[number] {
  let bestDir = DIRS[0];
  let bestDot = -Infinity;
  for (const d of DIRS) {
    const dot = d[0] * x + d[1] * z;
    if (dot > bestDot) { bestDot = dot; bestDir = d; }
  }
  return bestDir;
}

export function removeCarAt(cars: Vehicle[], i: number): void {
  for (let _s = i; _s < cars.length - 1; _s++) cars[_s] = cars[_s + 1];
  cars.pop();
}
