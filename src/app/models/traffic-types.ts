import type { VehicleType } from './types';

type Mix = ReadonlyArray<readonly [VehicleType, number]>;
const common: Mix = [
  ['sedan', 20], ['hatch', 16], ['muscle', 6], ['taxi', 9],
  ['pickup', 11], ['van', 12], ['bus', 5], ['truck', 5], ['semi', 2], ['moto', 7],
];

const special: Mix = [
  ['superbike', 0.1], ['ttrscup', 0.1], ['powerrage', 0.1],
  ['countach', 0.25], ['dmc', 0.25], ['apex', 0.25], ['ronin', 0.25], ['kaido', 0.25],
  ['ttrs', 0.5], ['fuoco', 0.5], ['kansainx', 0.5], ['delta', 0.5], ['charger69', 0.5],
  ['bavarian', 1], ['shogun', 1], ['esprit', 1], ['tofu86', 1],
  ['kanjo', 2], ['escort', 2], ['gol', 2], ['chevette', 2],
];

const nightCars = new Set<VehicleType>([
  'superbike', 'ttrscup', 'powerrage', 'apex', 'ronin', 'kaido', 'fuoco', 'kansainx', 'shogun', 'tofu86', 'kanjo',
]);
const dayCars = new Set<VehicleType>(['countach', 'dmc', 'delta', 'charger69', 'esprit', 'escort', 'gol', 'chevette']);
const total = (mix: Mix): number => mix.reduce((sum, [, weight]) => sum + weight, 0);

function buildMix(shift: number): Mix {
  const cars: Mix = special.map(([type, base]) => {
    const bias = nightCars.has(type) ? 1 : dayCars.has(type) ? -1 : 0;
    return [type, base * (1 + bias * shift)];
  });
  const scale = (100 - total(cars)) / total(common);
  return [...common.map(([type, weight]) => [type, weight * scale] as const), ...cars];
}

export const CIVIL_MIX = buildMix(0);
const day = buildMix(-0.5);
const night = buildMix(0.5);
const isNight = (hour: number): boolean => hour >= 18 || hour < 6;

function pick(mix: Mix, target: number): VehicleType {
  for (const [type, weight] of mix) {
    target -= weight;
    if (target < 0) return type;
  }
  return mix[mix.length - 1][0];
}

export function randomTrafficType(roll = Math.random(), hour?: number): VehicleType {
  return pick(hour === undefined ? CIVIL_MIX : isNight(hour) ? night : day, roll * 100);
}

// Stable street IDs keep one model on both client and server. Only admission varies by hour.
const roster: Mix = day.map(([type, weight], i) => [type, Math.max(weight, night[i][1])]);
const rosterTotal = total(roster);
const availability = new Map(roster.map(([type, peak], i) =>
  [type, { day: day[i][1] / peak, night: night[i][1] / peak }] as const));

// Keep the original 121-weight street fleet's common IDs, including trucks with collectible liveries.
const commonTotal = total(common);
const originalShare = commonTotal / 121;
const commonShare = total(roster.slice(0, common.length)) / rosterTotal;

export function rosterType(roll: number): VehicleType {
  if (roll >= commonShare) return pick(roster, roll * rosterTotal);
  const fraction = roll < originalShare ? roll / originalShare : (roll - originalShare) / (commonShare - originalShare);
  return pick(common, fraction * commonTotal);
}

export function trafficAvailable(type: VehicleType, roll: number, hour: number): boolean {
  const rates = availability.get(type);
  return !rates || roll < (isNight(hour) ? rates.night : rates.day);
}

export function trafficDiscovery(type: VehicleType) {
  const entry = special.find(([model]) => model === type);
  if (!entry && !common.some(([model]) => model === type)) return null;
  const period = nightCars.has(type) ? 'night' : dayCars.has(type) ? 'day' : 'any';
  return { rate: entry?.[1], period } as const;
}
