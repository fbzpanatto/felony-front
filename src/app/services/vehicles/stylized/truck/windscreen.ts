import * as THREE from 'three';
import { PartBin, conformPatch, orientLoft, roundCorners } from '../kit';
import { Pt, Pt3 } from '../types';
import { Dims } from './dims';
import { BACKING, C, GLASS_TINT } from './materials';
import { FRONT_CORNER_D, FRONT_CORNER_W, cabFrontFlatX, rakeZ } from './surface';
import { RAKE_DEPTH } from './constants';

const WRAP = 1.1;
const BASE_LIFT = 0.06;
const TOP_DROP = 0.09;
const GLASS_RADIUS = 0.12;
const FRIT = 0.045;
const GLASS_OFF = 0.016;
const FRIT_OFF = 0.003;
const BACKING_OFF = 0.006;
const CAP_OFF = 0.02;
const CAP_STEPS = 6;
const ROWS = 10;
const FRIT_ROWS = 32;
const COLS = 48;
const CORNER_ARC = (Math.PI / 2) * (FRONT_CORNER_W + FRONT_CORNER_D) / 2;

function wrapS(d: Dims): number {
  return cabFrontFlatX(d, d.screenBase) + CORNER_ARC * WRAP / (Math.PI / 2);
}

function surfacePoint(d: Dims, y: number, s: number, off: number): Pt3 {
  const flat = cabFrontFlatX(d, y);
  const sign = Math.sign(s) || 1;
  const theta = Math.max(0, (Math.abs(s) - flat) / CORNER_ARC) * (Math.PI / 2);
  const x = Math.min(Math.abs(s), flat) + FRONT_CORNER_W * Math.sin(theta);
  const z = rakeZ(d, y) - FRONT_CORNER_D * (1 - Math.cos(theta));
  const k = RAKE_DEPTH / (d.screenTop - d.screenBase);
  const normal = new THREE.Vector3(FRONT_CORNER_D * Math.sin(theta), 0, FRONT_CORNER_W * Math.cos(theta)).normalize();
  normal.y = k * normal.z;
  normal.normalize();
  return [sign * x + sign * normal.x * off, y + normal.y * off, z + normal.z * off];
}

function bounds(d: Dims, grow: number): { y0: number; y1: number; s: number } {
  return { y0: d.screenBase + BASE_LIFT - grow, y1: d.screenTop - TOP_DROP + grow, s: wrapS(d) + grow };
}

function rect(d: Dims): Pt[] {
  const { y0, y1, s } = bounds(d, 0);
  return [[y0, -s], [y0, s], [y1, s], [y1, -s]];
}

function rounded(d: Dims, grow: number): Pt[] {
  const { y0, y1, s } = bounds(d, grow);
  return roundCorners([[y0, -s], [y0, s], [y1, s], [y1, -s]], GLASS_RADIUS + grow, 4);
}

function cornerCaps(d: Dims): Pt[][] {
  const { y0, y1, s } = bounds(d, 0);
  const r = GLASS_RADIUS;
  return ([[y0, -s, 1, 1], [y0, s, 1, -1], [y1, s, -1, -1], [y1, -s, -1, 1]] as const).map(([yc, sc, dy, ds]): Pt[] => [
    [yc, sc],
    ...Array.from({ length: CAP_STEPS + 1 }, (_, i): Pt => {
      const a = (i * Math.PI) / (2 * CAP_STEPS);
      return [yc + dy * r * (1 - Math.cos(a)), sc + ds * r * (1 - Math.sin(a))];
    }),
  ]);
}

function patch(d: Dims, outline: readonly Pt[], off: number, rows: number, cols: number): THREE.BufferGeometry {
  const geo = conformPatch(outline, (y, s) => surfacePoint(d, y, s, off), rows, cols);
  return orientLoft(geo, [0, (d.screenBase + d.screenTop) / 2, d.cabFront + 5], 1);
}

export function addWindscreen(trim: PartBin, glass: PartBin, d: Dims): void {
  trim.add(patch(d, rounded(d, FRIT), FRIT_OFF, FRIT_ROWS, COLS), C.frame);
  for (const cap of cornerCaps(d)) trim.add(patch(d, cap, CAP_OFF, CAP_STEPS * 2, 6), C.frame);
  trim.add(patch(d, rect(d), BACKING_OFF, ROWS, COLS), BACKING.interior);
  glass.add(patch(d, rect(d), GLASS_OFF, ROWS, COLS), GLASS_TINT.screen);
}
