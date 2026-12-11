import { Pt, Pt3, SIDES } from '../types';
import { PartBin, conformPatch, orientLoft } from '../kit';
import { BACKING, GLASS_TINT } from '../passenger/materials';
import { BELT, DECK_TOP, SCREEN_BASE, WIN_TOP } from './constants';
import { End, endZ, flankEnd, halfWidth } from './surface';

const GLASS_OFF = 0.012;
const BACKING_OFF = 0.006;
const A_PILLAR = 0.09;
const C_PILLAR = 0.1;
const SIDE_PILLAR = 0.07;
const SCREEN_TOP = 1.29;
const REAR_TOP = 1.28;
const STEPS = 16;

/** Polygon in (a, b) between lo(a) and hi(a), sampled over [a0, a1]. */
function band(a0: number, a1: number, lo: (a: number) => number, hi: (a: number) => number): Pt[] {
  const as = Array.from({ length: STEPS + 1 }, (_, i) => a0 + ((a1 - a0) * i) / STEPS);
  return [...as.map((a): Pt => [a, lo(a)]), ...as.reverse().map((a): Pt => [a, hi(a)])];
}

/** Glass and its dark backing laid on the end surface, offset outward along the end's facing. */
function endGlass(body: PartBin, glass: PartBin, end: End, y0: number, y1: number, pillar: number, tint: number): void {
  const outline = band(y0, y1, (y) => -(halfWidth(y) - pillar), (y) => halfWidth(y) - pillar);
  const layers: [PartBin, number, number][] = [[glass, GLASS_OFF, tint], [body, BACKING_OFF, BACKING.interior]];
  for (const [bin, off, color] of layers) {
    const geo = conformPatch(outline, (y, x): Pt3 => [x, y + off * 0.6, endZ(end, x, y) + end * off], 8, 10);
    bin.add(orientLoft(geo, [0, (y0 + y1) / 2, endZ(end, 0, y0) - end], -1), color);
  }
}

export function addGlazing(body: PartBin, glass: PartBin): void {
  endGlass(body, glass, 1, SCREEN_BASE + 0.01, SCREEN_TOP, A_PILLAR, GLASS_TINT.screen);
  endGlass(body, glass, -1, DECK_TOP + 0.012, REAR_TOP, C_PILLAR, GLASS_TINT.rear);
  const side = band(BELT + 0.015, WIN_TOP, (y) => flankEnd(-1, y) + SIDE_PILLAR, (y) => flankEnd(1, y) - SIDE_PILLAR);
  for (const s of SIDES) {
    const layers: [PartBin, number, number][] = [[glass, GLASS_OFF, GLASS_TINT.side], [body, BACKING_OFF, BACKING.interior]];
    for (const [bin, off, color] of layers) {
      const geo = conformPatch(side, (y, z): Pt3 => [s * (halfWidth(y) + off), y, z], 6, 14);
      bin.add(orientLoft(geo, [0, (BELT + WIN_TOP) / 2, 0], -1), color);
    }
  }
}
