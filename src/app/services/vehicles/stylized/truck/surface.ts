import * as THREE from 'three';
import { Dims } from './dims';
import { CAB_REAR_LIP, RAKE_DEPTH, ROOF_ROUND_DEPTH } from './constants';

export type CabEnd = 1 | -1;

const ROOF_BLEND = 0.16;
const ROOF_INSET = 0.12;
const SILL_BLEND = 0.10;
const SILL_TUCK = 0.02;
const REAR_ROUND = 0.08;
export const FRONT_CORNER_W = 0.18;
export const FRONT_CORNER_D = 0.22;
const REAR_CORNER = 0.06;

function cornerWidth(end: CabEnd): number {
  return end > 0 ? FRONT_CORNER_W : REAR_CORNER;
}

function cornerDepth(end: CabEnd): number {
  return end > 0 ? FRONT_CORNER_D : REAR_CORNER;
}

function roofInset(d: Dims, y: number): number {
  const t = THREE.MathUtils.clamp(1 - (d.cabRoof - y) / ROOF_BLEND, 0, 1);
  return 1 - Math.sqrt(1 - t * t);
}

export function cabRoofHeights(d: Dims): number[] {
  return Array.from({ length: 9 }, (_, i) => d.cabRoof - (d.cabRoof - d.screenTop) * (1 - Math.sin(i * Math.PI / 16)));
}

export function cabHalfWidth(d: Dims, y: number): number {
  const sill = 1 - THREE.MathUtils.smoothstep(y, d.cabBottom, d.cabBottom + SILL_BLEND);
  return d.cabShellX - SILL_TUCK * sill - ROOF_INSET * roofInset(d, y);
}

export function rakeZ(d: Dims, y: number): number {
  return d.cabFront - ((y - d.screenBase) / (d.screenTop - d.screenBase)) * RAKE_DEPTH;
}

export function rakeY(d: Dims, z: number): number {
  return d.screenBase + ((d.cabFront - z) / RAKE_DEPTH) * (d.screenTop - d.screenBase);
}

function frontFlatZ(d: Dims, y: number): number {
  if (y <= d.screenBase) return d.cabFront;
  if (y <= d.screenTop) return rakeZ(d, y);
  const s = Math.min(1, (y - d.screenTop) / (d.cabRoof - d.screenTop));
  const t = 1 - Math.sqrt(1 - s);
  return d.cabFront - RAKE_DEPTH - ROOF_ROUND_DEPTH * t * t;
}

function endFlatZ(d: Dims, end: CabEnd, y: number): number {
  return end > 0 ? frontFlatZ(d, y) : d.cabRear + CAB_REAR_LIP + REAR_ROUND * roofInset(d, y);
}

export function cabFlankEnd(d: Dims, end: CabEnd, y: number): number {
  return endFlatZ(d, end, y) - end * cornerDepth(end);
}

export function cabFrontFlatX(d: Dims, y: number): number {
  return cabHalfWidth(d, y) - FRONT_CORNER_W;
}

export function cabEndZ(d: Dims, end: CabEnd, x: number, y: number): number {
  const w = cornerWidth(end);
  const flat = cabHalfWidth(d, y) - w;
  const u = THREE.MathUtils.clamp((Math.abs(x) - flat) / w, 0, 1);
  return endFlatZ(d, end, y) - end * cornerDepth(end) * (1 - Math.sqrt(1 - u * u));
}

export function cabEndSectionX(d: Dims, end: CabEnd, y: number): number[] {
  const w = cornerWidth(end);
  const flat = cabHalfWidth(d, y) - w;
  const flatSteps = end > 0 ? 2 : 1;
  const cornerSteps = end > 0 ? 8 : 4;
  const half = Array.from({ length: flatSteps + 1 }, (_, i) => flat * i / flatSteps);
  for (let i = 1; i <= cornerSteps; i++) half.push(flat + w * Math.sin(i * Math.PI / (2 * cornerSteps)));
  return [...half.slice(1).reverse().map((x) => -x), ...half];
}
