import { TILE_WIDTH_M } from '../../../models/world-descriptor';
import { emptyLine, laneParts } from './sp070-lane-cuts';

function straight(xs: number[]) {
  const line = emptyLine();
  for (const x of xs) {
    line.xs.push(x);
    line.zs.push(0);
    line.ys.push(x / 2);
    line.tx.push(1);
    line.tz.push(0);
  }
  return line;
}

describe('SP-070 lane batches', () => {
  it('resumes a long line across a tile boundary with continuous heights and tangents', () => {
    const border = TILE_WIDTH_M / 2;
    const line = straight(Array.from({ length: 1026 }, (_, i) => border + (i - 512.5) / 8));
    const steps = laneParts(line, line.xs.map(() => 20));
    expect(steps.next().done).toBeFalse();
    expect(steps.next().done).toBeFalse();
    const end = steps.next();
    if (!end.done) return fail('Unexpected extra batch');
    expect(end.value.map(p => p.i)).toEqual([0, 1]);
    const [left, right] = end.value;
    expect(left!.line.xs).toEqual([...line.xs.slice(0, 513), border]);
    expect(right!.line.xs).toEqual([border, ...line.xs.slice(513)]);
    expect(left!.line.ys[left!.line.ys.length - 1]).toBe(right!.line.ys[0]);
    expect(right!.line.ys[0]!).toBeCloseTo(border / 2, 10);
    expect(left!.line.ys.slice(0, -1)).toEqual(line.ys.slice(0, 513));
    expect(right!.line.ys.slice(1)).toEqual(line.ys.slice(513));
    for (const { line: part } of end.value) {
      expect(part.tx.every(x => x === 1)).toBeTrue();
      expect(part.tz.every(z => z === 0)).toBeTrue();
    }
  });

  it('keeps short-piece absorption and speed caps across the cleanup boundary', () => {
    const line = straight([...Array.from({ length: 17 }, (_, i) => i), 16.25, 17, 18]);
    const caps = line.xs.map((_, i) => i % 2 ? 12 : 20);
    const steps = laneParts(line, caps);
    expect(steps.next().done).toBeFalse();
    expect(steps.next().done).toBeFalse();
    const end = steps.next();
    if (!end.done) return fail('Unexpected extra batch');
    expect(end.value.length).toBe(18);
    expect(end.value[15]!.line.xs).toEqual([15, 16, 16.25]);
    expect(end.value[16]!.line.xs).toEqual([16.25, 17]);
    expect(end.value.map(p => p.cap)).toEqual([...caps.slice(0, 16), 12, 20]);
  });
});
