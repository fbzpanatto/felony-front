import type { RoadSectionInput } from './real-road';

export interface LaneTaper {
  readonly width: number;
  readonly marked: number;
}

interface Change {
  readonly mid: number;
  readonly from: number;
  readonly to: number;
  readonly half: number;
}

function changesOf(sections: readonly RoadSectionInput[], stations: readonly number[], perLane: number): Change[] {
  const list: Change[] = [];
  for (let k = 1; k < sections.length; k++) {
    const a = sections[k - 1]!, b = sections[k]!;
    if (a.lanes === b.lanes) continue;
    const at = b.fromIndex;
    const metres = Math.max(perLane, a.taperMetersPerLane ?? 0, b.taperMetersPerLane ?? 0);
    list.push({ mid: (stations[at - 1]! + stations[at]!) / 2, from: a.lanes, to: b.lanes, half: metres * Math.abs(b.lanes - a.lanes) / 2 });
  }
  return list.map((change, k) => {
    const room = Math.min(k ? (change.mid - list[k - 1]!.mid) / 2 : Infinity, k + 1 < list.length ? (list[k + 1]!.mid - change.mid) / 2 : Infinity);
    return { ...change, half: Math.min(change.half, room) };
  });
}

/** Lane width profile per point: each lane-count change ramps linearly over perLane metres per lane, centred on the change. */
export function laneTapers(sections: readonly RoadSectionInput[], stations: readonly number[], perLane: number): LaneTaper[] {
  const changes = changesOf(sections, stations, perLane);
  let run = 0;
  return stations.map((station, i) => {
    if (run + 1 < sections.length && i >= sections[run + 1]!.fromIndex) run++;
    const lanes = sections[run]!.lanes;
    const change = changes.find(c => Math.abs(station - c.mid) < c.half);
    if (!change) return { width: lanes, marked: lanes };
    const t = (station - (change.mid - change.half)) / (2 * change.half);
    return { width: change.from + (change.to - change.from) * t, marked: Math.min(change.from, change.to) };
  });
}
