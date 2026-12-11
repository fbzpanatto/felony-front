import { gridServiceAt, nearestGridService, SERVICE_SPACING_CHUNKS as S } from './service-grid';

describe('service grid', () => {
  const hx = -37, hy = 91;

  it('puts workshops on the cardinals and vaults on the diagonals of the origin', () => {
    expect(gridServiceAt(hx, hy, hx, hy)).toBeNull();
    for (const [dx, dy] of [[S, 0], [-S, 0], [0, S], [0, -S]]) expect(gridServiceAt(hx + dx, hy + dy, hx, hy)).toBe('repair');
    for (const [dx, dy] of [[12, 12], [12 - S, 12], [12, 12 - S], [12 - S, 12 - S]]) expect(gridServiceAt(hx + dx, hy + dy, hx, hy)).toBe('safe');
    expect(gridServiceAt(hx + 3, hy, hx, hy)).toBeNull();
  });

  it('finds the nearest service, never the origin itself', () => {
    const out = { cx: 0, cy: 0 };
    nearestGridService('repair', hx * 80, hy * 80, hx, hy, 80, out);
    expect(gridServiceAt(out.cx, out.cy, hx, hy)).toBe('repair');
    expect(Math.hypot(out.cx - hx, out.cy - hy)).toBe(S);
    nearestGridService('safe', (hx + 2 * S + 10) * 80, (hy - 3 * S) * 80, hx, hy, 80, out);
    expect([out.cx - hx, out.cy - hy]).toEqual([2 * S + 12, 12 - 3 * S]);
  });
});
