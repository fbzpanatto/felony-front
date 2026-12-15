import { MathUtils } from 'three';
import type { TownTile } from './town-pack';

const TAPER = 55;

export interface AvenueSection {
  readonly corridor: number;
  readonly station: number;
  readonly start: number;
  readonly end: number;
}

type Row = TownTile['roads'][number];

export function avenueSections(tiles: readonly TownTile[], axis: readonly number[] = []): Map<Row, AvenueSection> {
  const corridors = [
    { ways: [266394049], start: 50, end: 1300 },
    { ways: [229002381], start: 12, end: 390 },
    { ways: axis, start: -TAPER },
    { ways: [258848031], start: 0, openEnd: true },
    { ways: [268467817], start: -TAPER },
  ].map(route => ({ ...route, next: new Map<number, Row>(), incoming: new Set<number>(), length: 0 }));
  const byWay = new Map<number, typeof corridors[number]>();
  for (const corridor of corridors) for (const way of corridor.ways) byWay.set(way, corridor);
  for (const tile of tiles) for (const row of tile.roads) {
    const corridor = byWay.get(row[0]);
    if (!corridor) continue;
    corridor.next.set(row[1], row);
    corridor.incoming.add(row[2]);
    corridor.length += Math.hypot(row[6] - row[3], row[8] - row[5]) / 100;
  }

  const sections = new Map<Row, AvenueSection>();
  for (const corridor of corridors) {
    const { next, incoming, length } = corridor;
    if (!next.size) continue;
    let row = [...next.values()].find(r => !incoming.has(r[1]));
    let station = 0;
    const until = corridor.end ?? (corridor.openEnd ? length + TAPER : length);
    const fraction = (s: number) => MathUtils.smoothstep(Math.min(s - corridor.start, until - s), 0, TAPER);
    while (row) {
      const [, from, to, x, , z, u, , w] = row;
      const end = station + Math.hypot(u - x, w - z) / 100;
      sections.set(row, { corridor: corridor.ways[0], station, start: fraction(station), end: fraction(end) });
      next.delete(from);
      row = next.get(to);
      station = end;
    }
    if (next.size || Math.abs(station - length) > 1e-6 || station < (corridor.end ?? 0)) throw new Error('Incomplete avenue: ' + corridor.ways[0]);
  }
  return sections;
}
