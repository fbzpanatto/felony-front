import { appearancePools, pickAppearance } from './appearance-rarity';
import { BUS_LIVERY_COLORS, TRUCK_BRANDS, trafficLiveryId } from './vehicle-liveries';

describe('appearance rarity', () => {
  it('uses 50/25/15/10 and can select every art ID', () => {
    const pools = appearancePools(100);
    const counts = [0, 0, 0, 0];
    const ids = new Set<number>();

    for (let sample = 0; sample < 1000; sample++) {
      const id = pickAppearance(pools, (sample + 0.5) / 1000);
      counts[id % 4]++;
      ids.add(id);
    }

    expect(counts).toEqual([500, 250, 150, 100]);
    expect(ids.size).toBe(100);
    expect([0, 0.5, 0.75, 0.9].map(roll => pickAppearance(pools, roll))).toEqual([0, 1, 2, 3]);
  });

  it('keeps a truck brand in the same tier on a box truck and an articulated truck', () => {
    const random = spyOn(Math, 'random');
    for (const [tier, roll] of [0.49, 0.5, 0.75, 0.9].entries()) {
      random.and.returnValue(roll);
      expect(TRUCK_BRANDS[trafficLiveryId('truck')!] % 4).toBe(tier);
      expect(trafficLiveryId('semi')! % 4).toBe(tier);
      const bus = trafficLiveryId('bus')!;
      expect(bus).toBeLessThan(BUS_LIVERY_COLORS.length);
      expect(Math.max(0, bus - 7) % 4).toBe(tier);
    }
    random.calls.reset();
    expect(trafficLiveryId('sedan')).toBeUndefined();
    expect(random).not.toHaveBeenCalled();
  });
});
