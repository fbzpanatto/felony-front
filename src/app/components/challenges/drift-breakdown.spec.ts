import { driftBreakdown } from './drift-breakdown';

describe('Drift points breakdown', () => {
  it('allocates rounding differences without changing points or row order', () => {
    const rows = driftBreakdown(7948, 5331, 2601);
    expect(rows.map(row => row.points)).toEqual([7948, 5331, 2601]);
    expect(rows.map(row => row.share)).toEqual([50, 34, 16]);
    expect(driftBreakdown(1, 1, 1).map(row => row.share)).toEqual([34, 33, 33]);
    expect(driftBreakdown(1, 2, 3).map(row => row.share)).toEqual([17, 33, 50]);
  });

  it('does not invent a share for an empty score', () => {
    expect(driftBreakdown(0, 0, 0).map(row => row.share)).toEqual([0, 0, 0]);
  });
});
