import { domeGeo, drumGeo, colonnadeGeo } from '../building-kit';
import { Job, shellFaces, shopfront, shopWord } from '../facade-parts';
import type { BuildingType, Mix, Zone } from './style';

export function culturalMix(base: Readonly<Record<Zone, Mix>>, homes: BuildingType, landmark: BuildingType): Readonly<Record<Zone, Mix>> {
  const mix = (zone: Zone, type: BuildingType, share: number): Mix => [[type, share], ...base[zone].map(([key, weight]) => [key, weight * (1 - share)] as const)];
  return {
    downtown: mix('downtown', homes, 0.5), commercial: mix('commercial', homes, 0.55), residential: mix('residential', homes, 0.7),
    suburb: mix('suburb', homes, 0.65), industrial: base.industrial, civic: mix('civic', landmark, 0.65),
  };
}

export function traditionalBody(job: Job, rise: number, kind: 'std' | 'tall' | 'arched' | 'square' = 'tall', bay: number = 3.3, shop: boolean = true): Job {
  const base = { ...job, h: job.h - rise };
  const retail = shellFaces(base, kind, bay, shop ? shopWord(job.p, 9) : undefined);
  if (shop) shopfront(retail);
  return base;
}

export function chhatri(job: Job, u: number, v: number, base: number, size: number): void {
  const { p } = job;
  p.box(job.trim, u, base + 0.08, v, size, 0.16, size);
  for (const sign of [-1, 1]) p.piece(job.trim, colonnadeGeo(2, 0.08), u, base + 0.16, v + sign * size * 0.35, size * 0.7, 0.9, size * 0.07, 0, 1);
  p.piece(job.trim, drumGeo(), u, base + 1.06, v, size, 0.2, size, 0, 1);
  p.piece(job.trim, domeGeo(), u, base + 1.26, v, size, size * 0.45, size, 0, 1);
}
