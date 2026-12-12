import { mulberry32 } from '../../../models/utils';
import { trafficLiveryId } from '../../../models/vehicle-liveries';
import { randomTrafficType } from '../../vehicles/factory/vehicle-mix';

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
  const type = randomTrafficType(random());
  return { type, livery: trafficLiveryId(type, random()) };
}

const spacing = [180, 100, 50, 30] as const;
export const populationSpacing = (rank: number) => spacing[rank] ?? 30;

export function firstTrafficStation(seed: string, lane: string, rank: number): number {
  return randomFor(seed, lane)() * populationSpacing(rank);
}
