import { Pt, Pt3, StylizedWheelSlot, Vec3 } from '../types';
import { PartBin, loftSurface, orientLoft } from '../kit';
import { Dims, ARCH_LIP_BOTTOM } from './constants';
import { C } from './materials';
import { archLayoutFor } from './arches';
import { VanEnd, endSectionX, endZ, halfWidth } from './surface';

export const BUMPER_FACE = 0.032;
export const BUMPER_FACE_FROM = 0.13;
export const BUMPER_FACE_TO = 0.06;
const VALANCE = 0.026;
const REAR_TOP = 0.34;
const WRAP_ARCH_GAP = 0.03;

function section(y0: number, y1: number): Pt[] {
  return [
    [-0.03, y0],
    [0.02, y0],
    [VALANCE, y0 + 0.025],
    [VALANCE, y0 + 0.10],
    [BUMPER_FACE, y0 + BUMPER_FACE_FROM],
    [BUMPER_FACE, y1 - BUMPER_FACE_TO],
    [BUMPER_FACE - 0.008, y1 - 0.018],
    [0.015, y1],
    [-0.03, y1],
  ];
}

function planPath(d: Dims, end: VanEnd, y: number, wrapZ: number): { points: Pt[]; normals: Pt[] } {
  const body = endSectionX(d, end, y).map((x): Pt => [x, endZ(d, end, x, y)]);
  const hw = halfWidth(d, y);
  const points: Pt[] = [[-hw, wrapZ], ...body, [hw, wrapZ]];
  const normals = points.map((p, i): Pt => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const tx = b[0] - a[0];
    const tz = b[1] - a[1];
    const len = Math.hypot(tx, tz);
    const n: Pt = [tz / len, -tx / len];
    const out = n[0] * p[0] + n[1] * end > 0 ? 1 : -1;
    return [n[0] * out, n[1] * out];
  });
  return { points, normals };
}

function cap(edge: readonly Pt3[], target: Vec3): ReturnType<typeof loftSurface> {
  const n = edge.length;
  const center: Pt3 = [
    edge.reduce((s, p) => s + p[0], 0) / n,
    edge.reduce((s, p) => s + p[1], 0) / n,
    edge.reduce((s, p) => s + p[2], 0) / n,
  ];
  return orientLoft(loftSurface([[...edge, edge[0]], [...edge, edge[0]].map(() => center)]), target, 1);
}

export function rearBumperTop(d: Dims): number {
  return d.bottom + REAR_TOP;
}

/** Bumper as a lofted volume that wraps the corner and runs back along the flank to the arch. */
export function addBumper(trim: PartBin, d: Dims, slots: readonly StylizedWheelSlot[], steerMax: number, end: VanEnd, top: number): void {
  const y0 = d.bottom - 0.03;
  const mid = (y0 + top) / 2;
  const arches = archLayoutFor(d, slots, steerMax);
  const archEdge = end > 0
    ? Math.max(...arches.flatMap((a) => a.outline.map(([z]) => z)))
    : Math.min(...arches.flatMap((a) => a.outline.map(([z]) => z)));
  const wrapZ = archEdge + end * (ARCH_LIP_BOTTOM + WRAP_ARCH_GAP);
  const { points, normals } = planPath(d, end, mid, wrapZ);
  const rows = section(y0, top).map(([off, y]) => points.map(([x, z], i): Pt3 => [x + normals[i][0] * off, y, z + normals[i][1] * off]));
  const inside: Vec3 = [0, mid, endZ(d, end, 0, mid) - end * 1.0];
  trim.add(orientLoft(loftSurface(rows), inside, -1), C.bumper);
  for (const col of [0, points.length - 1]) {
    const edge = rows.map((row) => row[col]);
    trim.add(cap(edge, [edge[0][0], mid, edge[0][2] - end]), C.bumper);
  }
}
