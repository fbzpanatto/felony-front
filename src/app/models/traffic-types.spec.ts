import { CIVIL_MIX, randomTrafficType, rosterType, trafficAvailable } from './traffic-types';
import type { VehicleType } from './types';

describe('Civil traffic rarity', () => {
  function distribution(hour?: number) {
    const counts = new Map<VehicleType, number>();
    for (let i = 0; i < 8000; i++) {
      const type = randomTrafficType((i + 0.5) / 8000, hour);
      counts.set(type, (counts.get(type) ?? 0) + 1);
    }
    return counts;
  }

  it('preserves the base rarity over equal day and night draws', () => {
    const base = distribution(), day = distribution(6), night = distribution(18);
    expect(new Set(CIVIL_MIX.map(([type]) => type)).size).toBe(CIVIL_MIX.length);
    for (const [type, rate] of CIVIL_MIX) {
      expect(Math.abs((base.get(type) ?? 0) - rate * 80)).toBeLessThan(1);
      expect(Math.abs((day.get(type) ?? 0) + (night.get(type) ?? 0) - rate * 160)).toBeLessThan(2);
    }
    expect(day.get('ttrscup')).toBe(4);
    expect(night.get('ttrscup')).toBe(12);
    expect(day.get('superbike')).toBe(4);
    expect(night.get('superbike')).toBe(12);
    expect(day.get('ttrs')).toBe(40);
    expect(night.get('ttrs')).toBe(40);
    expect(day.get('dmc')).toBe(30);
    expect(night.get('dmc')).toBe(10);
  });

  it('keeps stable street IDs eligible across midnight and switches at headlamp hours', () => {
    for (const hour of [18, 23.99, 0, 5.99]) {
      expect(trafficAvailable('powerrage', 0.5, hour)).toBeTrue();
      expect(trafficAvailable('charger69', 0.5, hour)).toBeFalse();
    }
    for (const hour of [6, 17.99]) {
      expect(trafficAvailable('powerrage', 0.5, hour)).toBeFalse();
      expect(trafficAvailable('charger69', 0.5, hour)).toBeTrue();
    }
  });

  it('matches scheduled odds after filtering the fixed street roster', () => {
    for (const hour of [6, 18]) {
      const counts = new Map<VehicleType, number>();
      let eligible = 0;
      for (let i = 0; i < 100000; i++) {
        const type = rosterType((i + 0.5) / 100000);
        for (let j = 0; j < 30; j++) {
          if (!trafficAvailable(type, (j + 0.5) / 30, hour)) continue;
          counts.set(type, (counts.get(type) ?? 0) + 1);
          eligible++;
        }
      }
      for (const [type, count] of distribution(hour)) {
        expect(Math.abs((counts.get(type) ?? 0) / eligible - count / 8000)).withContext(type).toBeLessThan(0.0003);
      }
    }
  });
});
