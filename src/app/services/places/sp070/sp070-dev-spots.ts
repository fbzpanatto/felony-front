import { LANE_WIDTH } from '../real-road/real-road';
import type { Sp070Carriageway } from './sp070-pack';
import type { Sp070Road } from './sp070-road';
import { sectionAt } from './sp070-sites';

export type Sp070DevSpotKind = 'exit' | 'toll' | 'station' | 'uturn';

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
    case 'exit': return { c: 'e', meters: east[0]!.meters };
    case 'toll': return { c: plazas[0]!.c, meters: plazas[0]!.meters - APPROACH_M };
    case 'station': return { c: 'e', meters: station.from - APPROACH_M };
    case 'uturn': return { c: 'e', meters: east[east.length - 1]!.meters - APPROACH_M };
  }
}
