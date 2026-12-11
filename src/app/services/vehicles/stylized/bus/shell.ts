import * as THREE from 'three';
import { Pt, Pt3, SIDES, StylizedWheelSlot, Vec3 } from '../types';
import { PartBin, addBox, addChamfer, loftSurface, orientLoft } from '../kit';
import { loftClosedSections } from '../section-loft';
import { Dims } from './dims';
import { C } from './materials';
import { archLayoutFor, archRx } from './arches';
import { freeSpans } from './layout';
import { sidePanel } from './draw';
import { ARCH_LIP_BOTTOM, SKIRT_H } from './constants';
import { BusEnd, endSectionX, endSurfaceZ, flankEnd, roofHeights, shellHalfWidth } from './surface';

function endSection(d: Dims, end: BusEnd, y: number): Pt3[] {
  return endSectionX(d, y).map((x): Pt3 => [x, y, endSurfaceZ(d, end, x, y)]);
}

function fan(edge: readonly Pt3[], center: Pt3, target: Vec3): THREE.BufferGeometry {
  const geo = loftSurface([edge, edge.map(() => center)]);
  return orientLoft(geo, target, 1);
}

function setFlankNormals(geo: THREE.BufferGeometry, rows: readonly (readonly Pt3[])[], d: Dims, endCols: number, rightCols: number): void {
  const normals = geo.getAttribute('normal');
  const cols = rows[0].length + 1;
  const normal = new THREE.Vector3();
  const eps = 0.0001;
  rows.forEach((row, i) => {
    for (let j = 0; j < cols; j++) {
      const right = j >= endCols - 1 && j <= endCols + rightCols;
      const left = j === 0 || j >= 2 * endCols + rightCols - 1;
      if (!right && !left) continue;
      const [, y] = row[j % row.length];
      const slope = (shellHalfWidth(d, y + eps) - shellHalfWidth(d, y - eps)) / (2 * eps);
      normal.set(right ? 1 : -1, -slope, 0).normalize();
      normals.setXYZ(i * cols + j, normal.x, normal.y, normal.z);
    }
  });
}

export function addShell(body: PartBin, d: Dims, slots: readonly StylizedWheelSlot[]): void {
  const arches = archLayoutFor(d, slots);
  const rear = flankEnd(d, -1, d.bottom);
  const front = flankEnd(d, 1, d.bottom);
  const wall = Math.min(d.shellX - 0.1, ...arches.map((arch) => arch.innerWallX));
  const split = d.hgt * 0.43;
  const sideOutline = (side: BusEnd): Pt[] => [
    [rear, d.bottom],
    ...arches.filter((arch) => arch.side === side).sort((a, b) => a.z - b.z).flatMap((arch) => arch.outline),
    [front, d.bottom],
  ];
  const left = sideOutline(-1);
  const right = sideOutline(1);
  const section = (y: number, lower?: number): Pt3[] => {
    const ends = [endSection(d, -1, y), endSection(d, 1, y).reverse()];
    if (lower === undefined) return ends.flat();
    const flank = (points: readonly Pt[], side: BusEnd): Pt3[] => points.slice(1, -1).map(([z, floor]) => {
      const at = THREE.MathUtils.lerp(floor, split, lower);
      return [side * shellHalfWidth(d, at), at, z];
    });
    return [...ends[0], ...flank(right, 1), ...ends[1], ...flank(left, -1).reverse()];
  };

  const lower = [0, 0.065, 0.14, 0.66, 1].map((t) =>
    section(THREE.MathUtils.lerp(d.bottom, split, t), t));
  const upper = [split, d.belt, d.winTop, ...roofHeights(d)].map((y) => section(y));
  const inside: Vec3 = [0, d.belt, 0];
  const skirt = loftClosedSections(lower, inside);
  const cabin = loftClosedSections(upper, inside);
  const lowerNormals = skirt.getAttribute('normal');
  const upperNormals = cabin.getAttribute('normal');
  const lowerCols = lower[0].length + 1;
  const upperCols = upper[0].length + 1;
  const half = upper[0].length / 2;
  const rightCols = right.length - 2;
  setFlankNormals(skirt, lower, d, half, rightCols);
  setFlankNormals(cabin, upper, d, half, 0);
  const normal = new THREE.Vector3();
  const lowerJoin = lowerNormals.count - lowerCols;
  // Both lofts share the end sections. The intervening flank is straight at the join.
  for (let i = 0; i < lowerCols; i++) {
    const frontStart = half + rightCols;
    if (i < half || (i >= frontStart && i < frontStart + half) || i === lowerCols - 1) {
      const match = i === lowerCols - 1 ? upperCols - 1 : i < half ? i : i - rightCols;
      normal.fromBufferAttribute(upperNormals, match);
    } else {
      normal.set(i < frontStart ? 1 : -1, 0, 0);
    }
    lowerNormals.setXYZ(lowerJoin + i, normal.x, normal.y, normal.z);
  }
  for (let i = upperNormals.count - upperCols; i < upperNormals.count; i++) upperNormals.setXYZ(i, 0, 1, 0);
  body.add(skirt, C.paint);
  body.add(cabin, C.paint);
  const roof = upper[upper.length - 1];
  body.add(fan([...roof, roof[0]], [0, d.roof, 0], [0, d.hgt, 0]), C.paint);

  for (const side of SIDES) {
    const edge = (side > 0 ? right : left).map(([z, y]): Pt3 => [
      side * shellHalfWidth(d, y), y,
      z,
    ]);
    const inside = edge.map(([, y, z]): Pt3 => [side * wall, y, z]);
    body.add(orientLoft(loftSurface([edge, inside]), [0, 0, 0], 1), C.paint);
    body.add(orientLoft(loftSurface([inside, inside.map(([x, , z]): Pt3 => [x, d.bottom, z])]), [side * d.hw, d.bottom, 0], 1), C.paint);
  }
  addBox(body, C.paint, [0, d.bottom + 0.04, (front + rear) / 2], [2 * wall, 0.08, front - rear]);
  for (const end of [1, -1] as const) {
    const y = d.bottom;
    const edge = endSection(d, end, y);
    edge.push(edge[0]);
    body.add(fan(edge, [0, y, flankEnd(d, end, y)], [0, 0, 0]), C.paint);
  }
}

function archSpans(slots: readonly StylizedWheelSlot[]): Pt[] {
  const spans: Pt[] = [];
  for (const slot of slots) {
    const half = archRx(slot) + ARCH_LIP_BOTTOM;
    const lo = slot.z - half;
    const hi = slot.z + half;
    if (!spans.some(([a, b]) => a === lo && b === hi)) spans.push([lo, hi]);
  }
  return spans.sort((a, b) => a[0] - b[0]);
}

export function addRoofSkin(body: PartBin, d: Dims): void {
  const z0 = -d.half + 0.46;
  const z1 = d.half - 0.62;
  for (const x of [-0.98, -0.34, 0.34, 0.98]) {
    addChamfer(body, C.paint, [x, d.roof + 0.005, (z0 + z1) / 2 + 0.10], [0.045, 0.012, z1 - z0 - 0.55], 0.006);
  }
}

export function addSkirt(trim: PartBin, d: Dims, slots: readonly StylizedWheelSlot[]): void {
  const spans = freeSpans(-d.half + 0.38, d.half - 0.44, archSpans(slots));
  const top = d.bottom + SKIRT_H;
  for (const side of SIDES) {
    for (const [a, b] of spans) {
      if (b - a < 0.05) continue;
      sidePanel(trim, C.skirt, side, d.l1, 0.03, a, b, d.bottom, top - 0.04, d);
      sidePanel(trim, C.skirtStrip, side, d.l1 + 0.006, 0.03, a, b, top - 0.04, top);
    }
  }
}
