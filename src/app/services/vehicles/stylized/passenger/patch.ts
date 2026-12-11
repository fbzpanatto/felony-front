import * as THREE from 'three';
import { Pt, Pt3, SIDES, Vec3 } from '../types';
import { PartBin, conformPatch, loftSurface, mergeAll, orientLoft, polygonSpan, roundCorners } from '../kit';
import { CapFrame, EndCap } from './cap';
import { SurfaceMap, capFaceMap } from './groove';
import { offsetOutline } from './glass';

const PATCH_ROWS = 4;
const RING_STEP = 0.03;
export const PATCH_COLS = 10;

/** Outlines are [y, x]: conformPatch slices rows along y and spreads columns across x. */
export function rounded(y0: number, y1: number, x0: number, x1: number, radius: number): Pt[] {
  return roundCorners([[y0, x0], [y1, x0], [y1, x1], [y0, x1]], radius, 3);
}

function surfaceMap(frame: CapFrame, cap: EndCap, lift: number): (y: number, x: number) => Pt3 {
  const map = capFaceMap(frame, cap);
  return (y, x) => map.at(y, x, lift);
}

export function patchSide(frame: CapFrame, cap: EndCap, outline: readonly Pt[], lift: number, side: number, cols: number = PATCH_COLS, rows: number = PATCH_ROWS): THREE.BufferGeometry {
  const shaped = outline.map(([y, x]): Pt => [y, side * x]);
  return orientLoft(conformPatch(shaped, surfaceMap(frame, cap, lift), rows, cols), [0, 0.7, cap.dir * 50], 1);
}

function patchPair(frame: CapFrame, cap: EndCap, outline: readonly Pt[], lift: number, cols: number, rows: number): THREE.BufferGeometry[] {
  return SIDES.map((side) => patchSide(frame, cap, outline, lift, side, cols, rows));
}

export function addPatch(bin: PartBin, frame: CapFrame, cap: EndCap, outline: readonly Pt[], lift: number, color: number, cols: number = PATCH_COLS, rows: number = PATCH_ROWS): void {
  for (const geo of patchPair(frame, cap, outline, lift, cols, rows)) bin.add(geo, color);
}

export function overlayOf(frame: CapFrame, cap: EndCap, outline: readonly Pt[], lift: number, cols: number = PATCH_COLS, rows: number = PATCH_ROWS): THREE.BufferGeometry {
  return mergeAll(patchPair(frame, cap, outline, lift, cols, rows));
}

export function addCentre(bin: PartBin, frame: CapFrame, cap: EndCap, outline: readonly Pt[], lift: number, color: number, cols: number = PATCH_COLS, rows: number = PATCH_ROWS): void {
  const geo = orientLoft(conformPatch(outline, surfaceMap(frame, cap, lift), rows, cols), [0, 0.7, cap.dir * 50], 1);
  bin.add(geo, color);
}

export interface RingOptions {
  lift: number;
  rise: number;
  width: number;
  color: number;
  wallColor: number;
}

function densify(outline: readonly Pt[], step: number): Pt[] {
  const out: Pt[] = [];
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    const parts = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < parts; k++) out.push([a[0] + ((b[0] - a[0]) * k) / parts, a[1] + ((b[1] - a[1]) * k) / parts]);
  });
  return out;
}

/** A raised border around `outline` ([a, b] points on `map`): sloped outer wall, flat rim, steep inner wall. */
export function addRing(bin: PartBin, map: SurfaceMap, outline: readonly Pt[], o: RingOptions): void {
  const stages: { off: number; lift: number }[] = [
    { off: o.width + o.rise * 0.6, lift: o.lift },
    { off: o.width, lift: o.lift + o.rise },
    { off: 0, lift: o.lift + o.rise },
    { off: -0.002, lift: o.lift },
  ];
  const dense = densify(outline, RING_STEP);
  const rows: Pt3[][] = stages.map((s) => {
    const loop = offsetOutline(dense, s.off).map(([a, b]) => map.at(a, b, s.lift));
    return [...loop, loop[0]];
  });
  const target: Vec3 = [map.outside[0] * 50, map.outside[1] * 50 + 0.7, map.outside[2] * 50];
  const rim = loftSurface([rows[1], rows[2]]);
  const probe = rim.getIndex()!.getX(1);
  orientLoft(rim, target, 1);
  const flipped = rim.getIndex()!.getX(1) !== probe;
  bin.add(rim, o.color);
  for (const k of [0, 2]) {
    const pair = flipped ? [rows[k + 1], rows[k]] : [rows[k], rows[k + 1]];
    bin.add(loftSurface(pair), o.wallColor);
  }
}

/** Strips across `axis` (0: constant first coordinate) at each `at`, clipped inside the lens outline with `inset` to spare. */
export function lensStrips(outline: readonly Pt[], axis: 0 | 1, at: readonly number[], width: number, inset: number): Pt[][] {
  const swapped: Pt[] = axis === 0 ? [...outline] : outline.map(([a, b]): Pt => [b, a]);
  const strips: Pt[][] = [];
  for (const v of at) {
    const span = polygonSpan(swapped, v);
    if (!span || span[1] - span[0] <= 2 * inset) continue;
    const lo = span[0] + inset;
    const hi = span[1] - inset;
    const rect: Pt[] = [[v - width / 2, lo], [v + width / 2, lo], [v + width / 2, hi], [v - width / 2, hi]];
    strips.push(axis === 0 ? rect : rect.map(([a, b]): Pt => [b, a]));
  }
  return strips;
}
