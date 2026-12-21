import type { VehicleType } from './types';

type Mix = ReadonlyArray<readonly [VehicleType, number]>;
const common: Mix = [
  ['sedan', 20], ['hatch', 16], ['muscle', 6], ['taxi', 9],
  ['pickup', 11], ['van', 12], ['bus', 5], ['truck', 5], ['semi', 2], ['moto', 7],
];

const special: Mix = [
  ['superbike', 1], ['ttrscup', 1], ['powerrage', 1],
  ['countach', 1.25], ['dmc', 1.25], ['apex', 1.25], ['ronin', 1.25], ['kaido', 1.25],
  ['ttrs', 1.5], ['fuoco', 1.5], ['kansainx', 1.5], ['delta', 1.5], ['charger69', 1.5],
  ['bavarian', 1.75], ['shogun', 1.75], ['esprit', 1.75], ['tofu86', 1.75],
  ['kanjo', 2.5], ['escort', 2.5], ['gol', 2.5], ['chevette', 2.5],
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
const originalTotal = 121;
const heavy = new Set<VehicleType>(['bus', 'truck', 'semi']);
const heavyTotal = total(common.filter(([type]) => heavy.has(type)));
const peaks: Mix = day.slice(common.length).map(([type, weight], i) =>
  [type, Math.max(weight, night[common.length + i][1])]);
const lightScale = (originalTotal - heavyTotal - total(peaks)) / (total(common) - heavyTotal);
const retained: Mix = common.map(([type, weight]) => [type, heavy.has(type) ? weight : weight * lightScale]);
const availability = new Map([...retained, ...peaks].map(([type, peak], i) =>
  [type, { day: day[i][1] / peak, night: night[i][1] / peak }] as const));

export function rosterType(roll: number): VehicleType {
  let target = roll * originalTotal;
  let released = 0;
  // Keep heavy vehicle IDs and their stickers. Pool the freed part of each light vehicle range.
  for (const [i, [type, weight]] of common.entries()) {
    const gap = weight - retained[i][1];
    if (target < gap) return pick(peaks, released + target);
    if (target < weight) return type;
    released += gap;
    target -= weight;
  }
  return pick(peaks, released + target);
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
