import type { VehicleType, VehicleUpgrades } from '../../models/types';

export type Point = readonly [x: number, z: number];
export interface ChallengeBuild {
  readonly type: VehicleType;
  readonly upgrades: Partial<VehicleUpgrades>;
}

export interface Challenge {
  name: string;
  goal: string;
  length: number;
  targets: readonly [number, number, number];
}

export interface Course extends Challenge {
  gateWidths: readonly number[];
  start: Point;
  gates: readonly Point[];
}

export const RANK_LIMIT_MS = 600_000;
/** An online race waits longer for the slow cars. */
export const RACE_LIMIT_MS = 900_000;
export const MEDALS = ['Bronze', 'Prata', 'Ouro'] as const;

export function stars(course: Challenge, value: number): number {
  return course.targets.filter(target => value >= target).length;
}

export function segment(course: Course, index: number) {
  const a = course.gates[index - 1] ?? course.start, b = course.gates[index];
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const length = Math.hypot(dx, dz);
  return { a, b, length, sin: dx / length, cos: dz / length };
}
