import * as THREE from 'three';
import { Pt } from '../types';
import { pchip } from './curves';
import { BELT, BOTTOM, DECK_TOP, ROOF_Y } from './constants';

export type End = 1 | -1;

const swap = (points: readonly Pt[]): Pt[] => points.map(([z, y]): Pt => [y, z]);

/** Side elevation of each end on the centre line, [z, y] with y rising: bumper, nose, hood, cowl, windscreen, roof. */
const FRONT: readonly Pt[] = [
  [2.30, 0.18], [2.38, 0.30], [2.40, 0.44], [2.375, 0.50], [2.29, 0.58], [2.17, 0.66], [1.99, 0.74], [1.75, 0.82],
  [1.58, 0.86], [1.37, 0.90], [1.02, 0.94], [0.74, 0.98], [0.51, 1.10], [0.28, 1.22], [0.12, 1.30], [-0.06, 1.34], [-0.30, 1.352],
];
/** Underside sweep, tail panel, deck, rear glass, roof. */
const REAR: readonly Pt[] = [
  [-2.00, 0.18], [-2.17, 0.26], [-2.30, 0.34], [-2.37, 0.44], [-2.395, 0.55], [-2.395, 0.80], [-2.375, 0.90], [-2.33, 0.96],
  [-2.24, 1.0], [-2.10, 1.025], [-1.90, 1.042], [-1.66, 1.06], [-1.37, 1.14], [-1.12, 1.22], [-0.82, 1.30], [-0.59, 1.34], [-0.30, 1.352],
];
const frontZ = pchip(swap(FRONT));
const rearZ = pchip(swap(REAR));

/** Half width by height: sill tuck, waist at 0.46 m, shoulder roll into the belt, leaning side glass, roof crown. */
export const halfWidth = pchip([
  [0.18, 1.0], [0.24, 1.03], [0.30, 1.035], [0.46, 1.048], [0.62, 1.04], [0.70, 1.025], [0.74, 1.012], [0.78, 0.998],
  [0.82, 0.97], [0.86, 0.925], [0.90, 0.865], [0.94, 0.815], [0.98, 0.79], [1.06, 0.765], [1.14, 0.72], [1.22, 0.66],
  [1.28, 0.61], [1.32, 0.55], [1.345, 0.45],
]);

/** Plan corner of each end by height, [y, width, depth]: a round nose at bumper level, a blunt fender and hood, a tight cabin corner. */
const CORNER_ROWS: Record<End, readonly (readonly [number, number, number])[]> = {
  1: [[0.18, 0.42, 0.3], [0.44, 0.48, 0.32], [0.6, 0.44, 0.26], [0.74, 0.35, 0.16], [0.86, 0.28, 0.12], [0.96, 0.16, 0.1], [1.4, 0.16, 0.1]],
  [-1]: [[0.18, 0.5, 0.35], [0.5, 0.58, 0.38], [0.74, 0.5, 0.3], [0.9, 0.4, 0.22], [0.98, 0.3, 0.15], [1.06, 0.16, 0.1], [1.4, 0.16, 0.1]],
};
const cornerW = { 1: pchip(CORNER_ROWS[1].map(([y, w]): Pt => [y, w])), [-1]: pchip(CORNER_ROWS[-1].map(([y, w]): Pt => [y, w])) };
const cornerD = { 1: pchip(CORNER_ROWS[1].map(([y, , d]): Pt => [y, d])), [-1]: pchip(CORNER_ROWS[-1].map(([y, , d]): Pt => [y, d])) };
const MIN_FLAT = 0.1;

export function cornerWidth(end: End, y: number): number {
  return Math.min(cornerW[end](y), halfWidth(y) - MIN_FLAT);
}

function cornerDepth(end: End, y: number): number {
  return cornerD[end](y);
}

/** Lateral crown: the end profile is read higher toward the sides, so hood, deck and glass bow forward at the centre. */
function crown(end: End, y: number): number {
  const low = 0.03;
  const panel = end > 0 ? 0.05 : 0.06;
  const glass = end > 0 ? 0.12 : 0.1;
  const toPanel = THREE.MathUtils.smoothstep(y, 0.7, 0.8);
  const toGlass = THREE.MathUtils.smoothstep(y, end > 0 ? BELT : DECK_TOP - 0.01, (end > 0 ? BELT : DECK_TOP) + 0.05);
  return low + (panel - low) * toPanel + (glass - panel) * toGlass;
}

export function profileZ(end: End, y: number): number {
  const at = THREE.MathUtils.clamp(y, BOTTOM, 1.352);
  return end > 0 ? frontZ(at) : rearZ(at);
}

export function endZ(end: End, x: number, y: number): number {
  const hw = halfWidth(y);
  const cw = cornerWidth(end, y);
  const flat = hw - cw;
  const ax = Math.abs(x);
  const xc = Math.min(ax, flat);
  const u = THREE.MathUtils.clamp((ax - flat) / cw, 0, 1);
  return profileZ(end, y + crown(end, y) * xc * xc) - end * cornerDepth(end, y) * (1 - Math.sqrt(1 - u * u));
}

export function flankEnd(end: End, y: number): number {
  return endZ(end, halfWidth(y), y);
}

const FLAT_COLUMNS: readonly number[] = [0, 0.22, 0.42, 0.6, 0.75, 0.87, 0.95, 1];
const CORNER_STEPS = 8;

/** Plan section of one end, left to right: crowned middle, then a quarter-circle corner into the flank. */
export function endSectionX(end: End, y: number): number[] {
  const cw = cornerWidth(end, y);
  const flat = halfWidth(y) - cw;
  const half = FLAT_COLUMNS.map((f) => flat * f);
  for (let i = 1; i <= CORNER_STEPS; i++) half.push(flat + cw * Math.sin((i * Math.PI) / (2 * CORNER_STEPS)));
  return [...half.slice(1).reverse().map((x) => -x), ...half];
}

const HOOD_ROWS = Array.from({ length: 11 }, (_, i) => 0.74 + 0.02 * i);
const DECK_ROWS = Array.from({ length: 9 }, (_, i) => 0.96 + 0.0125 * i);
const ROOF_ROWS = [1.28, 1.3, 1.315, 1.325, 1.333, 1.339, ROOF_Y];

/** Every height where an end bends; the shell loft needs a row on each. */
export function shellRowHeights(): number[] {
  const ys = [...FRONT, ...REAR].map(([, y]) => y).concat(HOOD_ROWS, DECK_ROWS, ROOF_ROWS, [BELT, 0.24, 0.38, 0.52, 0.66, 1.18]);
  const kept: number[] = [];
  for (const y of ys.filter((v) => v >= BOTTOM && v <= ROOF_Y).sort((a, b) => a - b)) {
    if (!kept.length || y - kept[kept.length - 1] > 0.004) kept.push(y);
  }
  return kept;
}
