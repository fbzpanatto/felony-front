import type { VehicleType } from './types';

export const CIVIL_MIX: ReadonlyArray<readonly [VehicleType, number]> = [
  ['sedan', 20], ['hatch', 16], ['muscle', 6], ['taxi', 9],
  ['pickup', 11], ['van', 12], ['bus', 5], ['truck', 5], ['semi', 2], ['moto', 7],
  ['kaido', 1], ['fuoco', 1], ['ronin', 1], ['apex', 1],
  ['shogun', 2], ['charger69', 2], ['tofu86', 3], ['countach', 1], ['dmc', 2],
  ['esprit', 2], ['kanjo', 2], ['kansainx', 1], ['bavarian', 2], ['escort', 2], ['gol', 4], ['delta', 1]
];

const CIVIL_TOTAL: number = CIVIL_MIX.reduce((sum, [, weight]) => sum + weight, 0);

export function randomTrafficType(roll = Math.random()): VehicleType {
  let r = roll * CIVIL_TOTAL;
  for (const [type, weight] of CIVIL_MIX) {
    r -= weight;
    if (r <= 0) return type;
  }
  return 'sedan';
}
