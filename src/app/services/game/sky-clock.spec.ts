import { headlampLevel } from './sky-clock';

describe('Headlamp timing', () => {
  it('fades to zero by sunrise and keeps the evening schedule', () => {
    expect(headlampLevel(5.5)).toBe(1);
    expect(headlampLevel(5.9)).toBe(1);
    expect(headlampLevel(5.95)).toBeCloseTo(.5, 8);
    expect(headlampLevel(6 - 1 / 3600)).toBeLessThan(.0001);
    expect(headlampLevel(6)).toBe(0);
    expect(headlampLevel(17.99)).toBe(0);
    expect(headlampLevel(18)).toBe(1);
    expect(headlampLevel(0)).toBe(1);
  });
});
