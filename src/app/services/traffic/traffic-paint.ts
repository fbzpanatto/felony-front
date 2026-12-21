import { Color, SRGBColorSpace } from 'three';
import { specialPaintIndex, superbikeRaceIndex } from '../../models/traffic-brands';
import type { Vehicle } from '../../models/vehicle';
import { SPECIAL_PAINTS, SpecialPaintType, VEHICLE_PAINTS, SUPERBIKE_RACE_PAINTS, SUPERBIKE_SOLID_PAINTS } from '../../models/vehicle-paints';

export function specialTrafficPaint(type: SpecialPaintType, index = specialPaintIndex(Math.random())): number {
  const palette = VEHICLE_PAINTS[type];
  return index === palette.length ? SPECIAL_PAINTS[type] : palette[index] ?? palette[0];
}

export function superbikeTrafficPaint(cars: readonly Vehicle[], current?: number, livery = superbikeRaceIndex(Math.random())): number {
  return SUPERBIKE_RACE_PAINTS[livery] ?? trafficPaint(SUPERBIKE_SOLID_PAINTS, cars, current);
}

function paintFamily(hex: number): string {
  const { h, s, l } = new Color(hex).getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
  if (s * (1 - Math.abs(2 * l - 1)) < 0.12) {
    if (l < 0.25) return 'black';
    return l > 0.86 ? 'white' : 'grey';
  }
  const hue = h * 360;
  if (hue < 16 || hue >= 340) return 'red';
  if (hue < 45) return 'orange';
  if (hue < 75) return 'yellow';
  if (hue < 165) return 'green';
  if (hue < 200) return 'teal';
  return hue < 255 ? 'blue' : 'purple';
}

export function trafficPaint(palette: readonly number[], cars: readonly Vehicle[], current?: number): number {
  const counts = new Map<string, number>();
  for (const car of cars) {
    if (!car.alive || car.isTrailer || car.role !== 'traffic') continue;
    const family = paintFamily(car.color);
    counts.set(family, (counts.get(family) ?? 0) + 1);
  }
  const usage = palette.map(hex => counts.get(paintFamily(hex)) ?? 0);
  const min = Math.min(...usage);
  const available = palette.filter((_, i) => usage[i] === min);
  if (current !== undefined && available.includes(current)) return current;
  return available[Math.floor(Math.random() * available.length)];
}
