import { mulberry32 } from '../../../models/utils';
import { hasSpecialPaint, specialPaintIndex, superbikeRaceIndex, trafficLiveryId } from '../../../models/traffic-brands';
import { rosterType } from '../../../models/traffic-types';

export interface TrafficObservation {
  id: string;
  x: number;
  y: number;
  z: number;
  angle: number;
  trailerAngle?: number;
  speed: number;
}

function randomFor(seed: string, id: string) {
  let hash = 2166136261;
  for (const ch of seed + '/' + id) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  return mulberry32(hash >>> 0);
}

export function trafficAppearance(seed: string, id: string) {
  const random = randomFor(seed, id);
  const type = rosterType(random());
  const roll = random();
  const livery = type === 'superbike' ? superbikeRaceIndex(roll)
    : hasSpecialPaint(type) ? specialPaintIndex(roll) : trafficLiveryId(type, roll);
  return { type, livery, availabilityRoll: random() };
}

const spacing = [70, 45, 28, 20] as const;
export const populationSpacing = (rank: number) => spacing[rank] ?? 20;

export function firstTrafficStation(seed: string, lane: string, rank: number): number {
  return randomFor(seed, lane)() * populationSpacing(rank);
}
