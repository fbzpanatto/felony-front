import * as THREE from 'three';
import { Dims } from './dims';
import { RAKE_TOP_INSET, RAKE_TOP_RATIO, SKIRT_H } from './constants';

export type BusEnd = 1 | -1;

const ROOF_BLEND = 0.19;
const CORNER_WIDTH = 0.225;
const CAMBER = 0.022;
const END_SETBACK = 0.018;

function roofInset(d: Dims, y: number): number {
  const t = THREE.MathUtils.clamp(1 - (d.roof - y) / ROOF_BLEND, 0, 1);
  return 1 - Math.sqrt(1 - t * t);
}

export function roofHeights(d: Dims): number[] {
  return Array.from({ length: 9 }, (_, i) => d.roof - ROOF_BLEND * (1 - Math.sin(i * Math.PI / 16)));
}

export function shellHalfWidth(d: Dims, y: number): number {
  const sill = 1 - THREE.MathUtils.smoothstep(y, d.bottom, d.bottom + SKIRT_H);
  return d.shellX - 0.026 * sill - 0.21 * roofInset(d, y);
}

function rake(d: Dims, y: number): number {
  const start = d.screenBase;
  const blend = 0.14;
  const t = Math.max(0, y - start + blend);
  const rise = t < 2 * blend ? t * t / (4 * blend) : y - start;
  return rise * (RAKE_TOP_INSET + d.frontSurf - d.half) / (d.hgt * RAKE_TOP_RATIO - start);
}

function endFlatZ(d: Dims, end: BusEnd, y: number): number {
  const inset = roofInset(d, y) * (end > 0 ? 0.23 : 0.15);
  return end > 0 ? d.frontSurf - rake(d, y) - inset - END_SETBACK : d.rearSurf + inset + END_SETBACK;
}

function cornerDepth(end: BusEnd): number {
  return end > 0 ? 0.36 : 0.29;
}

export function flankEnd(d: Dims, end: BusEnd, y: number): number {
  return endFlatZ(d, end, y) - end * cornerDepth(end);
}

export function endSurfaceZ(d: Dims, end: BusEnd, x: number, y: number): number {
  const flat = shellHalfWidth(d, y) - CORNER_WIDTH;
  const absX = Math.abs(x);
  const u = THREE.MathUtils.clamp((absX - flat) / CORNER_WIDTH, 0, 1);
  const crown = CAMBER * (1 - Math.min(1, absX / flat) ** 2) ** 2;
  const wrap = cornerDepth(end) * (1 - Math.sqrt(1 - u * u));
  return endFlatZ(d, end, y) + end * (crown - wrap);
}

export function endSectionX(d: Dims, y: number): number[] {
  const width = shellHalfWidth(d, y);
  const flat = width - CORNER_WIDTH;
  const half = Array.from({ length: 8 }, (_, i) => flat * i / 7);
  for (let i = 1; i <= 9; i++) half.push(flat + CORNER_WIDTH * Math.sin(i * Math.PI / 18));
  return [...half.slice(1).reverse().map((x) => -x), ...half];
}

export function flankSurfaceX(d: Dims, z: number, y: number): number {
  const end = z > 0 ? 1 : -1;
  const u = THREE.MathUtils.clamp(end * (z - flankEnd(d, end, y)) / cornerDepth(end), 0, 1);
  return shellHalfWidth(d, y) - CORNER_WIDTH * (1 - Math.sqrt(1 - u * u));
}
