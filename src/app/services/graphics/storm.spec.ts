import { Storm } from './storm';

describe('Storm', () => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function halfHour(rate: number): { strikes: number; flashes: number; worst: number } {
    const storm = new Storm(), rises: number[] = [];
    let last = 0, falling = true, worst = 0;
    for (let t = 0; t < 1800; t += 1 / 60) {
      storm.update(1 / 60, 1, true, rate, 0);
      if (storm.flash > last + .05 && falling) {
        rises.push(t);
        falling = false;
        worst = Math.max(worst, rises.filter(at => at > t - 1).length);
      } else if (storm.flash < last) falling = true;
      last = storm.flash;
    }
    return { strikes: storm.thunder.length, flashes: rises.length, worst };
  }

  it('strikes as often per minute as asked, and never flashes more than three times in a second', () => {
    for (const rate of [2, 6, 30]) {
      const { strikes, flashes, worst } = halfHour(rate);
      expect(strikes / 30 / rate).withContext(rate + ' per minute').toBeGreaterThan(.75);
      expect(strikes / 30 / rate).withContext(rate + ' per minute').toBeLessThan(1.25);
      if (!calm) expect(flashes).toBeGreaterThan(strikes);
      expect(worst).toBeLessThanOrEqual(3);
    }
    expect(halfHour(0).strikes).toBe(0);
  });

  it('sends the thunder after the light, by the distance', () => {
    const storm = new Storm();
    storm.strike(true, 0, 1029);
    expect(storm.thunder[0].wait).toBeCloseTo(3, 1);
  });

  it('stays dark without rain', () => {
    const storm = new Storm();
    for (let i = 0; i < 6000; i++) storm.update(1 / 60, 0, true, 30, 0);
    expect(storm.thunder.length).toBe(0);
    expect(storm.flash).toBe(0);
  });
});
