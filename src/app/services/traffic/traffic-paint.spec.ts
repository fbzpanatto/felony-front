import { Vehicle } from '../../models/vehicle';
import { superbikeRaceIndex } from '../../models/traffic-brands';
import { SUPERBIKE_RACE_PAINTS, SUPERBIKE_SOLID_PAINTS } from '../../models/vehicle-paints';
import { FIXED_COLORS, SEDAN_PALETTE } from '../vehicles/factory/vehicle-mix';
import { superbikeTrafficPaint, trafficPaint } from './traffic-paint';

describe('trafficPaint', () => {
  const blue = 0x1f5fbf;
  const red = 0xc02a2a;
  const palette = [blue, red];
  const car = (hex: number) => new Vehicle('traffic', 'hatch', hex);

  it('reserves one in five Superbike rolls for all five racing designs combined', () => {
    const rolls = Array.from({ length: 1000 }, (_, i) => superbikeRaceIndex(i / 1000));
    expect(rolls.filter(index => index === -1).length).toBe(800);
    for (const [index, paint] of SUPERBIKE_RACE_PAINTS.entries()) {
      expect(rolls.filter(slot => slot === index).length).toBe(40);
      expect(superbikeTrafficPaint([], SUPERBIKE_SOLID_PAINTS[0], index)).toBe(paint);
    }
    expect(superbikeRaceIndex(0.20)).toBe(-1);
  });

  it('counts different shades of blue together across models', () => {
    const fleet = [new Vehicle('traffic', 'muscle', 0x1846a6), car(blue), car(red)];
    expect(trafficPaint(palette, fleet, blue)).toBe(red);
    expect(trafficPaint(palette, [car(red)])).toBe(blue);
  });

  it('keeps a recycled paint when tied and ignores police, trailers and destroyed cars', () => {
    const destroyed = car(blue);
    destroyed.alive = false;
    const trailer = car(blue);
    trailer.isTrailer = true;
    const police = new Vehicle('police', 'interceptor', blue);
    expect(trafficPaint(palette, [destroyed, trailer, police], blue)).toBe(blue);
  });

  it('offers black first on the Civic and keeps blue available on the hatch', () => {
    expect(SEDAN_PALETTE[0]).toBe(0x1a1d22);
    expect([...SEDAN_PALETTE] as number[]).not.toContain(blue);
    expect([...SEDAN_PALETTE] as number[]).not.toContain(0x1e59bc);
    expect(FIXED_COLORS.hatch).toContain(blue);
  });
});
