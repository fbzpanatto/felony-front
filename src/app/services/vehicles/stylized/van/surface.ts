import * as THREE from 'three';
import { Pt } from '../types';
import { quadSamples } from '../kit';
import { Dims, REAR_ROOF_DROP, ROOF_REAR_INSET } from './constants';

export type VanEnd = 1 | -1;

const ROOF_BLEND = 0.10;
const ROOF_INSET = 0.07;
const SILL_BLEND = 0.10;
const SILL_TUCK = 0.02;
const NOSE_ROUND_H = 0.04;
const NOSE_ROUND_D = 0.08;
const HOOD_CROWN = 0.03;
const ROOF_CAP_LEAN = 0.14;
const FRONT_CORNER_W = 0.12;
const HOOD_CREASE_FRONT = 0.58;
const HOOD_CREASE_REAR = 0.74;
const HOOD_CREASE_BAND = 0.022;
const HOOD_PANEL = 0.04;
const HOOD_CROWN_LIFT = 0.012;
const HOOD_CHANNEL_OFFSET = 0.09;
const HOOD_CHANNEL_WIDTH = 0.05;
const HOOD_CHANNEL_DEPTH = 0.008;
const FENDER_SWELL = 0.02;
const FENDER_SWELL_INSET = 0.07;
const FENDER_SWELL_WIDTH = 0.09;
export const HOOD_DECAL_LIFT = HOOD_PANEL + HOOD_CROWN_LIFT;
const FRONT_CORNER_D = 0.16;
const REAR_CORNER = 0.06;

function cornerWidth(end: VanEnd): number {
  return end > 0 ? FRONT_CORNER_W : REAR_CORNER;
}

function cornerDepth(end: VanEnd): number {
  return end > 0 ? FRONT_CORNER_D : REAR_CORNER;
}

function roofInset(d: Dims, y: number): number {
  const t = THREE.MathUtils.clamp(1 - (d.roofY - y) / ROOF_BLEND, 0, 1);
  return 1 - Math.sqrt(1 - t * t);
}

function bezier(p0: Pt, p1: Pt, p2: Pt, t: number): Pt {
  const u = 1 - t;
  return [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]];
}

/** Side elevation of the front centre line, as [z, y] with y strictly rising. */
export function frontProfile(d: Dims): Pt[] {
  const nose: Pt = [d.frontSurf, d.noseTop];
  const cowl: Pt = [d.cowlZ, d.cowlY];
  const hoodCtrl: Pt = [(d.frontSurf + d.cowlZ) / 2, (d.noseTop + d.cowlY) / 2 + HOOD_CROWN];
  const t0 = NOSE_ROUND_D / (d.frontSurf - d.cowlZ);
  const hood = Array.from({ length: 6 }, (_, i) => bezier(nose, hoodCtrl, cowl, t0 + ((1 - t0) * i) / 5));
  const screenTop: Pt = [d.screenTopZ, d.screenTopY];
  const roofEdge: Pt = [d.roofFrontZ, d.roofY];
  return [
    [d.frontSurf, d.bottom],
    [d.frontSurf, d.noseTop - NOSE_ROUND_H],
    ...quadSamples([d.frontSurf, d.noseTop - NOSE_ROUND_H], nose, hood[0], 4),
    ...hood.slice(1),
    screenTop,
    ...quadSamples(screenTop, [d.screenTopZ - ROOF_CAP_LEAN, d.roofY], roofEdge, 6),
  ];
}

export function rearProfile(d: Dims): Pt[] {
  const drop: Pt = [d.rearSurf, d.roofY - REAR_ROOF_DROP];
  const edge: Pt = [-d.half + ROOF_REAR_INSET, d.roofY];
  return [[d.rearSurf, d.bottom], drop, ...quadSamples(drop, [d.rearSurf, d.roofY], edge, 4)];
}

function profileZ(points: readonly Pt[], y: number): number {
  for (let i = 1; i < points.length; i++) {
    const [z0, y0] = points[i - 1];
    const [z1, y1] = points[i];
    if (y <= y1 || i === points.length - 1) return z0 + ((z1 - z0) * (y - y0)) / (y1 - y0);
  }
  return points[0][0];
}

export function roofHeights(d: Dims): number[] {
  return Array.from({ length: 6 }, (_, i) => d.roofY - ROOF_BLEND * (1 - Math.sin((i * Math.PI) / 10)));
}

/** Every height where an end or the roof shoulder bends; the shell loft needs a row on each. */
export function shellRowHeights(d: Dims): number[] {
  const ys = [...frontProfile(d), ...rearProfile(d)].map(([, y]) => y).concat(roofHeights(d), [d.belt, d.winTop]);
  const sorted = ys.filter((y) => y >= d.bottom && y <= d.roofY).sort((a, b) => a - b);
  return sorted.filter((y, i) => i === 0 || y - sorted[i - 1] > 0.004);
}

export function halfWidth(d: Dims, y: number): number {
  const sill = 1 - THREE.MathUtils.smoothstep(y, d.bottom, d.bottom + SILL_BLEND);
  return d.shellX - SILL_TUCK * sill - ROOF_INSET * roofInset(d, y);
}

function hoodProgress(d: Dims, y: number): number {
  return THREE.MathUtils.clamp((y - d.noseTop) / (d.cowlY - d.noseTop), 0, 1);
}

/** Half-width of the raised centre panel; its creases converge from the lamps toward the cowl. */
export function hoodCreaseX(d: Dims, y: number): number {
  return THREE.MathUtils.lerp(d.shellX - HOOD_CREASE_FRONT, d.shellX - HOOD_CREASE_REAR, hoodProgress(d, y));
}

/** Extra height of the hood at lateral position x: raised centre panel, soft crown and a shallow channel outside each crease. */
export function hoodLift(d: Dims, x: number, y: number): number {
  const band = THREE.MathUtils.smoothstep(y, d.noseTop - 0.08, d.noseTop - 0.02) * (1 - THREE.MathUtils.smoothstep(y, d.cowlY - 0.07, d.cowlY - 0.005));
  if (band <= 0) return 0;
  const xc = hoodCreaseX(d, y);
  const ax = Math.abs(x);
  const panel = 1 - THREE.MathUtils.smoothstep(ax, xc - HOOD_CREASE_BAND, xc + HOOD_CREASE_BAND);
  const crown = Math.max(0, 1 - (ax / xc) ** 2);
  const channel = Math.exp(-(((ax - xc - HOOD_CHANNEL_OFFSET) / HOOD_CHANNEL_WIDTH) ** 2));
  const fender = Math.exp(-(((ax - (halfWidth(d, y) - FRONT_CORNER_W - FENDER_SWELL_INSET)) / FENDER_SWELL_WIDTH) ** 2));
  return band * (HOOD_PANEL * panel + HOOD_CROWN_LIFT * crown - HOOD_CHANNEL_DEPTH * channel + FENDER_SWELL * fender);
}

function endFlatZ(d: Dims, end: VanEnd, y: number, x: number = 0): number {
  if (end < 0) return profileZ(rearProfile(d), y);
  return profileZ(frontProfile(d), y - hoodLift(d, x, y));
}

export function flankEnd(d: Dims, end: VanEnd, y: number): number {
  return endFlatZ(d, end, y) - end * cornerDepth(end);
}

export function endZ(d: Dims, end: VanEnd, x: number, y: number): number {
  const w = cornerWidth(end);
  const flat = halfWidth(d, y) - w;
  const u = THREE.MathUtils.clamp((Math.abs(x) - flat) / w, 0, 1);
  return endFlatZ(d, end, y, Math.min(Math.abs(x), flat)) - end * cornerDepth(end) * (1 - Math.sqrt(1 - u * u));
}

export function endSectionX(d: Dims, end: VanEnd, y: number): number[] {
  const w = cornerWidth(end);
  const flat = halfWidth(d, y) - w;
  const cornerSteps = end > 0 ? 8 : 5;
  const xc = hoodCreaseX(d, y);
  const b = HOOD_CREASE_BAND;
  const half = end > 0
    ? [0, xc * 0.35, xc * 0.7, xc - b, xc - b / 3, xc + b / 3, xc + b, xc + HOOD_CHANNEL_OFFSET, flat - FENDER_SWELL_INSET - FENDER_SWELL_WIDTH / 2, flat - FENDER_SWELL_INSET, flat - FENDER_SWELL_INSET / 3, flat]
    : [0, flat];
  for (let i = 1; i <= cornerSteps; i++) half.push(flat + w * Math.sin((i * Math.PI) / (2 * cornerSteps)));
  return [...half.slice(1).reverse().map((x) => -x), ...half];
}
