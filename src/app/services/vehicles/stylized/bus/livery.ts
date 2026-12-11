import { Pt, StylizedRigSpec, StylizedWheelSlot } from '../types';
import { archOutline } from '../kit';
import { dimsFor } from './dims';
import { layeringFor, sideWindowRange } from './layout';
import { archLayoutFor } from './arches';
import {
  ARCH_DIVISIONS,
  ARCH_LIP_BOTTOM,
  ARCH_LIP_CROWN,
  RAIL_H,
  SKIRT_H,
} from './constants';

export interface BusLiverySegment {
  side: 1 | -1;
  z0: number;
  z1: number;
  y0: number;
  y1: number;
  x: number;
}

export interface BusLiveryLayout {
  zLo: number;
  zHi: number;
  y0: number;
  y1: number;
  segments: BusLiverySegment[];
}

export function busLiverySegments(spec: StylizedRigSpec, _slots: readonly StylizedWheelSlot[]): BusLiveryLayout {
  const d = dimsFor(spec);
  const [zLo, zHi] = sideWindowRange(d);
  const y0 = d.bottom + SKIRT_H;
  const y1 = d.belt - RAIL_H;
  const x = layeringFor(d).liveryX;
  const segments = ([1, -1] as const).map((side): BusLiverySegment => ({ side, z0: zLo, z1: zHi, y0, y1, x }));
  return { zLo, zHi, y0, y1, segments };
}

function clipAbove(points: readonly Pt[], y: number): Pt[] {
  const first = points.findIndex((p) => p[1] >= y);
  if (first < 0) return [];
  let last = points.length - 1;
  while (points[last][1] < y) last--;
  const cross = (a: Pt, b: Pt): Pt => [a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), y];
  const head: Pt[] = first > 0 && points[first][1] > y ? [cross(points[first - 1], points[first])] : [];
  const tail: Pt[] = last < points.length - 1 && points[last][1] > y ? [cross(points[last], points[last + 1])] : [];
  return [...head, ...points.slice(first, last + 1), ...tail];
}

export function busLiveryOutline(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): Pt[] {
  const d = dimsFor(spec);
  const { zLo, zHi, y0, y1 } = busLiverySegments(spec, slots);
  const notches = archLayoutFor(d, slots)
    .filter((arch) => arch.side === 1)
    .sort((a, b) => a.z - b.z)
    .flatMap((arch) => clipAbove(
      archOutline(arch.z, arch.cy, arch.rx + ARCH_LIP_CROWN, arch.ry + ARCH_LIP_CROWN, ARCH_LIP_BOTTOM - ARCH_LIP_CROWN, d.bottom, ARCH_DIVISIONS),
      y0,
    ));
  return [[zLo, y0], ...notches, [zHi, y0], [zHi, y1], [zLo, y1]];
}
