import { FlatPavement } from './flat-pavement';

describe('flat pavement', () => {
  it('joins an existing midpoint even when no strip needed clipping', () => {
    const positions = [0, 0, 0, 0, 0, 4, 4, 0, 0, 2, 0, 2, 4, 0, 4];
    const indices: number[] = [];
    const flat = new FlatPavement(positions, positions.map(() => 1), indices);
    flat.add(0, 1, 2);
    flat.add(1, 4, 3);
    flat.add(3, 4, 2);
    flat.finish();
    expect(indices.length).toBe(12);
    expect(positions.slice(-3)).toEqual([2, 0, 2]);
  });

  it('covers overlapping strips once while keeping another elevation intact', () => {
    const positions = [0, 0, 0, 0, 0, 4, 4, 0, 0, 2, 0, 0, 2, 0, 4, 6, 0, 0, 0, 1, 0, 0, 1, 4, 4, 1, 0];
    for (let i = 1; i < positions.length; i += 3) positions[i] += 38.59;
    const colors = positions.map(() => 0.5);
    const indices: number[] = [];
    const flat = new FlatPavement(positions, colors, indices);
    flat.add(0, 1, 2);
    flat.add(3, 4, 5);
    flat.add(6, 7, 8);
    flat.finish();
    const area = [0, 0];
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = indices.slice(i, i + 3).map(k => 3 * k);
      const signed = ((positions[b + 2] - positions[a + 2]) * (positions[c] - positions[a])
        - (positions[c + 2] - positions[a + 2]) * (positions[b] - positions[a])) / 2;
      expect(signed).toBeGreaterThan(0);
      area[Math.round(positions[a + 1] - 38.59)] += signed;
    }
    expect(area).toEqual([14, 8]);
    const shared = indices.filter(i => positions[i * 3] === 2 && positions[i * 3 + 2] === 2);
    expect(shared.length).toBeGreaterThanOrEqual(3);
    expect(colors.length).toBe(positions.length);
  });
});
