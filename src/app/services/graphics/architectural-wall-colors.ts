import { SHOP_SOLIDS, SHOP_WALLS, WALLS_AMERICAN, WALLS_EUROPEAN, WALLS_LATIN } from '../../models/palette';

export const ARCHITECTURAL_WALL_COLORS: Readonly<Record<string, number>> = Object.fromEntries(
  [...SHOP_WALLS, ...WALLS_AMERICAN, ...WALLS_EUROPEAN, ...WALLS_LATIN]
    .map(([, trim]) => [`wall_${trim}`, SHOP_SOLIDS[trim]]),
);

const TRIM_DIM = 0.72;

function dim(hex: number): number {
  const c = (shift: number): number => Math.round(((hex >> shift) & 0xff) * TRIM_DIM) << shift;
  return c(16) | c(8) | c(0);
}

export const TRIM_TONES: Readonly<Record<string, number>> = Object.fromEntries(
  Object.entries({ ...SHOP_SOLIDS, ...ARCHITECTURAL_WALL_COLORS }).map(([key, hex]) => [`tone_${key}`, dim(hex)]),
);

/** Trim in a darker tone of its own wall, so sills, pilasters and canopies read as part of the building. */
export function trimTone(wall: string): string {
  const key = `tone_${wall}`;
  return TRIM_TONES[key] === undefined ? wall : key;
}

export function architecturalWallColor(color: string): string {
  const key = `wall_${color}`;
  return ARCHITECTURAL_WALL_COLORS[key] === undefined ? color : key;
}
