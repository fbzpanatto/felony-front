import { STREET_CONFIG } from './street-config';

export const DIRS: number[][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function laneWidth(lane: number): number {
  return lane === 0 ? STREET_CONFIG.LANE_INNER : STREET_CONFIG.LANE_OUTER;
}

const offsetCache = new Map<number[], [{ x: number; z: number }, { x: number; z: number }]>();
for (const d of DIRS) {
  offsetCache.set(d, [
    { x: d[1] * laneWidth(0), z: -d[0] * laneWidth(0) },
    { x: d[1] * laneWidth(1), z: -d[0] * laneWidth(1) }
  ]);
}

export function laneOffset(dir: number[], lane: number = 0): { x: number; z: number } {
  const cached = offsetCache.get(dir);
  if (cached) return cached[lane];
  const d = laneWidth(lane);
  return { x: dir[1] * d, z: -dir[0] * d };
}

export function turnSpeedFor(radius: number, maxLateralG: number): number {
  return Math.sqrt(maxLateralG * 9.81 * radius) * 0.86;
}

export function stopProfile(dist: number, brake: number): number {
  return Math.sqrt(Math.max(0, 2 * Math.max(4, brake) * 0.7 * dist));
}

export function turnKind(dir: readonly number[], next: readonly number[]): number {
  const cross = dir[0] * next[1] - dir[1] * next[0];
  return cross === 0 ? 0 : (cross > 0 ? 1 : -1);
}
