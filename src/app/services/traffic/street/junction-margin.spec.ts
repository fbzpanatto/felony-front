import { STREET_STOP_MARGIN } from '../../city/street-signals';
import { junctionMargin } from './street-traffic';

describe('junctionMargin', () => {
  it('keeps the full margin on a long lane', () => {
    expect(junctionMargin(100, 2.2, 2.2)).toBe(3);
  });

  it('shrinks the margin so a car still fits a short lane', () => {
    const margin = junctionMargin(12, 2.2, 2.2);
    expect(margin).toBeCloseTo(1.9);
    expect(2.2 + margin).toBeLessThan(12 - 2.2 - Math.min(margin, STREET_STOP_MARGIN));
  });

  it('turns negative when the car is longer than the lane', () => {
    expect(junctionMargin(4, 2.5, 2.5)).toBeLessThan(0);
  });

  it('never places a car outside the lane', () => {
    for (let length = 4; length <= 60; length += 0.5) {
      const margin = junctionMargin(length, 2.2, 2.2);
      if (margin < 0) continue;
      const first = 2.2 + margin, last = length - 2.2 - Math.min(margin, STREET_STOP_MARGIN);
      expect(first).toBeLessThanOrEqual(last);
      expect(first - 2.2).toBeGreaterThanOrEqual(0);
      expect(last + 2.2).toBeLessThanOrEqual(length);
    }
  });
});
