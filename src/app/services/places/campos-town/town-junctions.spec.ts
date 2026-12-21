import { markingGaps, markingGapSteps } from './town-markings';
import type { TownPack, TownSpan } from './town-pack';
import { openCorners } from './town-junctions';

type Mutable = TownSpan & { radius: number; endRadius: number };

function span(way: number, a: number, b: number, from: [number, number], to: [number, number], radius: number, oneWay: boolean, lanes = 1): Mutable {
  const dx = to[0] - from[0], dz = to[1] - from[1];
  return { a, b, x: from[0], y: 0, z: from[1], dx, dy: 0, dz, invLengthSq: 1 / (dx * dx + dz * dz), radius, endRadius: radius,
    station: 0, laneWidth: 5.94, main: false, way, road: { oneWay, lanes, highway: 'residential' } as TownSpan['road'] };
}

function connect(spans: Mutable[]): Map<number, Mutable[]> {
  const map = new Map<number, Mutable[]>();
  for (const s of spans) for (const node of [s.a, s.b]) map.set(node, [...map.get(node) ?? [], s]);
  return map;
}

describe('town junctions', () => {
  it('publishes marking gaps only after the last junction, even after cancellation', () => {
    const spans = [0, 10].flatMap(node => [
      span(1, node, node + 1, [0, 0], [30, 0], 5, false),
      span(2, node, node + 2, [0, 0], [-30, 0], 5, false),
      span(3, node, node + 3, [0, 0], [0, 30], 5, false),
    ]);
    const pack = { connections: connect(spans) } as unknown as TownPack;
    let clock = 0;
    spyOn(performance, 'now').and.callFake(() => clock += 3);
    const job = markingGapSteps(pack);
    expect(job.next().done).toBeFalse();
    expect(job.next().done).toBeFalse();
    job.return(new Map());
    const gaps = markingGaps(pack);
    expect([...gaps.keys()]).toEqual([0, 10]);
    expect(markingGapSteps(pack).next().value).toBe(gaps);
  });

  it('keeps the kerbs straight where a two-way street parts into its one-way pair', () => {
    const street = span(1, 10, 0, [-30, 0], [0, 0], 6.24, false, 2);
    const out = span(2, 0, 11, [0, 0], [20, 2], 4.75, true);
    const back = span(3, 12, 0, [20, -6], [0, 0], 4.75, true);
    openCorners(connect([street, out, back]));
    expect(street.endRadius).toBe(6.24);
  });

  it('still opens the mouth of a side street meeting a one-way avenue', () => {
    const street = span(1, 10, 0, [0, -30], [0, 0], 6.24, false, 2);
    const ahead = span(2, 0, 11, [0, 0], [30, 0], 4.75, true);
    const behind = span(3, 12, 0, [-30, 0], [0, 0], 4.75, true);
    openCorners(connect([street, ahead, behind]));
    expect(street.endRadius).toBeGreaterThan(6.24);
  });

  it('does not widen a two-way street that runs on through a T junction', () => {
    const side = span(1, 10, 0, [0, -30], [0, 0], 6.24, false, 2);
    const ahead = span(2, 0, 11, [0, 0], [30, 0], 6.24, false, 2);
    const behind = span(3, 12, 0, [-30, 0], [0, 0], 6.24, false, 2);
    openCorners(connect([side, ahead, behind]));
    expect([ahead.radius, behind.endRadius]).toEqual([6.24, 6.24]);
    expect(side.endRadius).toBeGreaterThan(6.24);
  });
});
