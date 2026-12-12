import { kaidoDialSpeed } from './kaido-dial-speed';

describe('Kaido speedometer', () => {
  it('smooths a rising reading and catches up at a steady speed', () => {
    const shown = kaidoDialSpeed(10, 10, 12, 0.05);
    expect(shown).toBeGreaterThan(10);
    expect(shown).toBeCloseTo(10.11, 2);
    expect(kaidoDialSpeed(shown, 12, 12, 2)).toBeCloseTo(12, 2);
  });

  it('falls on the first slowing sample even when the dial trails the car', () => {
    expect(kaidoDialSpeed(20, 25, 24, 0.05)).toBeCloseTo(19.2, 6);
    expect(kaidoDialSpeed(20, 25, 0, 0.05)).toBe(0);
  });
});
