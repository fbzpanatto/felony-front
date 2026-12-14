import { MathUtils } from 'three';
import type { TownTile } from './town-pack';

const corridors = new Map([
  [266394049, { name: 'Avenida Adhemar de Barros', start: 50, end: 1300 }],
  [229002381, { name: 'Avenida José de Oliveira Damas', start: 12, end: 390 }],
]);
const TAPER = 55;

export interface AvenueSection {
  readonly station: number;
  readonly start: number;
  readonly end: number;
}

type Row = TownTile['roads'][number];

export function avenueSections(tiles: readonly TownTile[]): Map<Row, AvenueSection> {
  const sections = new Map<Row, AvenueSection>();
  for (const [way, corridor] of corridors) {
    const next = new Map<number, Row>();
    const incoming = new Set<number>();
    for (const tile of tiles) for (const row of tile.roads) {
      if (row[0] !== way) continue;
      next.set(row[1], row);
      incoming.add(row[2]);
    }
    if (!next.size) continue;
    let row = [...next.values()].find(r => !incoming.has(r[1]));
    let station = 0;
    const fraction = (s: number) => MathUtils.smoothstep(Math.min(s - corridor.start, corridor.end - s), 0, TAPER);
    while (row) {
      const [, from, to, x, , z, u, , w] = row;
      const end = station + Math.hypot(u - x, w - z) / 100;
      sections.set(row, { station, start: fraction(station), end: fraction(end) });
      next.delete(from);
      row = next.get(to);
      station = end;
    }
    if (next.size || station < corridor.end) throw new Error('Incomplete avenue: ' + corridor.name);
  }
  return sections;
}
