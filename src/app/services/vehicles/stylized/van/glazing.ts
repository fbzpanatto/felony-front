import * as THREE from 'three';
import { Pt, Pt3, SIDES } from '../types';
import { PartBin, loftSurface, orientLoft, roundCorners, sideShape } from '../kit';
import { Dims, SCREEN_RAKE, WINDOW_RUBBER } from './constants';
import { BACKING, C, GLASS_TINT } from './materials';
import { cabLayout } from './sides';
import { inset, sideSlab } from './draw';
import { endZ, halfWidth } from './surface';

const SCREEN_WRAP = 0.05;
const SCREEN_BASE_LIFT = 0.035;
const SCREEN_TOP_DROP = 0.03;
const SCREEN_RADIUS = 0.09;
const SCREEN_FRAME = 0.035;
const SCREEN_ROWS = 10;
const SCREEN_COLS = 13;
const FRAME_OFF = 0.004;
const BACKING_OFF = 0.007;
const GLASS_OFF = 0.010;
const WIPER_LEN = 0.56;
const WIPER_X = 0.25;

const SIDE_RADIUS = 0.07;
const SIDE_FRAME_DEPTH = 0.012;
const SIDE_FRAME_LIFT = 0.010;
const SIDE_GLASS_LIFT = 0.007;
const SIDE_BACKING_LIFT = 0.004;

/** Glass surface lying on the front of the cab, wrapping into the A-pillar corners with rounded corners. */
function screenSurface(d: Dims, grow: number, off: number): THREE.BufferGeometry {
  const y0 = d.cowlY + SCREEN_BASE_LIFT - grow / Math.hypot(1, SCREEN_RAKE);
  const y1 = d.screenTopY - SCREEN_TOP_DROP + grow / Math.hypot(1, SCREEN_RAKE);
  const along = (y1 - y0) * Math.hypot(1, SCREEN_RAKE);
  const r = SCREEN_RADIUS + grow;
  const lift = off * Math.hypot(1, SCREEN_RAKE);
  const rows: Pt3[][] = [];
  for (let i = 0; i <= SCREEN_ROWS; i++) {
    const t = (1 - Math.cos((i * Math.PI) / SCREEN_ROWS)) / 2;
    const y = y0 + (y1 - y0) * t;
    const edge = Math.min(t, 1 - t) * along;
    const w = halfWidth(d, y) - 0.12 + SCREEN_WRAP + grow;
    const round = edge < r ? r - Math.sqrt(Math.max(0, r * r - (r - edge) ** 2)) : 0;
    const half = w - round;
    rows.push(Array.from({ length: SCREEN_COLS }, (_, j): Pt3 => {
      const x = -half * Math.cos((j * Math.PI) / (SCREEN_COLS - 1));
      return [x, y, endZ(d, 1, x, y) + lift];
    }));
  }
  return orientLoft(loftSurface(rows), [0, (y0 + y1) / 2, d.cowlZ - 2], -1);
}

export function addWindshield(trim: PartBin, glass: PartBin, d: Dims): void {
  trim.add(screenSurface(d, SCREEN_FRAME, FRAME_OFF), C.rubber);
  trim.add(screenSurface(d, 0, BACKING_OFF), BACKING.interior);
  glass.add(screenSurface(d, 0, GLASS_OFF), GLASS_TINT.screen);

  const y = d.cowlY + SCREEN_BASE_LIFT + 0.02;
  const z = endZ(d, 1, 0, y) + 0.02 * Math.hypot(1, SCREEN_RAKE);
  for (const side of SIDES) {
    const arm = new THREE.BoxGeometry(WIPER_LEN, 0.012, 0.016).rotateZ(side * 0.08).translate(side * WIPER_X, y, z);
    trim.add(arm, C.wiper);
  }
}

function sideWindow(d: Dims): Pt[] {
  const cab = cabLayout(d);
  return roundCorners([
    [cab.glassBeltRearZ, d.belt],
    [cab.glassBeltFrontZ, d.belt],
    [cab.glassTopFrontZ, d.winTop],
    [cab.glassBeltRearZ, d.winTop],
  ], SIDE_RADIUS, 4);
}

export function sideWindowFrame(d: Dims): Pt[] {
  return inset(sideWindow(d), -WINDOW_RUBBER);
}

export function addCabWindows(trim: PartBin, glass: PartBin, d: Dims): void {
  const window = sideWindow(d);
  const frame = sideWindowFrame(d);
  for (const side of SIDES) {
    trim.add(sideSlab(frame, [window], d.shellX + SIDE_FRAME_LIFT, SIDE_FRAME_DEPTH + SIDE_FRAME_LIFT, side), C.rubber);
    trim.add(sideSlab(window, [], d.shellX + SIDE_BACKING_LIFT, 0.004, side), BACKING.interior);
    glass.add(sideShape(window, side * (d.shellX + SIDE_GLASS_LIFT), side), GLASS_TINT.side);
  }
}
