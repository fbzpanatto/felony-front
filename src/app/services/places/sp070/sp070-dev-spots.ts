import { LANE_WIDTH } from '../real-road/real-road';
import type { Sp070Carriageway } from './sp070-pack';
import type { Sp070Road } from './sp070-road';
import { sectionAt } from './sp070-sites';

export type Sp070DevSpotKind = 'start' | 'cacapava' | 'sp123' | 'exit' | 'toll' | 'station' | 'uturn' | 'junction';

const APPROACH_M = 150;

export function sp070DevSpot(road: Sp070Road, kind: Sp070DevSpotKind): { x: number; z: number; angle: number } {
  const { c, meters } = target(road, kind);
  const sections = road.frames[c].road.sections;
  const first = sections[0]!.meters, last = sections[sections.length - 1]!.meters;
  const s = sectionAt(sections, Math.min(last, Math.max(first, meters)));
  const offset = -(s.layout.lanes - 1) / 2 * LANE_WIDTH;
  return { x: s.p.x + s.tz * offset, z: s.p.z - s.tx * offset, angle: Math.atan2(s.tx, s.tz) };
}

function target(road: Sp070Road, kind: Sp070DevSpotKind): { c: Sp070Carriageway; meters: number } {
  const { plazas, station } = road.sites;
  const east = road.frames.e.road.sections;
  switch (kind) {
    case 'start': return { c: 'e', meters: east[0]!.meters + 92 };
    case 'sp123': return { c: 'e', meters: east.at(-1)!.meters - 100 };
    case 'cacapava': return { c: 'e', meters: plazas.find(p => p.id === 'cacapava-e')!.meters - APPROACH_M };
    case 'exit': return road.reverseTurn
      ? { c: 'w', meters: road.frames.w.road.sections.at(-1)!.meters - 92 }
      : { c: 'e', meters: east[0]!.meters };
    case 'toll': return { c: plazas[0]!.c, meters: plazas[0]!.meters - APPROACH_M };
    case 'station': return { c: 'e', meters: station.from - APPROACH_M };
    case 'junction':
    case 'uturn': {
      const reverse = kind === 'uturn' && road.reverseTurn;
      const c = reverse ? 'w' : 'e';
      const p = (reverse || road.uturn).centre[0]!;
      return { c, meters: road.frames[c].road.sample(p.x,p.z).along - APPROACH_M };
    }
  }
}
