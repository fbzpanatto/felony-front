import * as THREE from 'three';
import { Pt, Pt3, SIDES, StylizedWheelSlot, Vec3 } from '../types';
import { PartBin, addChamfer, loftSurface, orientLoft } from '../kit';
import { loftClosedSections } from '../section-loft';
import { Dims } from './constants';
import { C } from './materials';
import { archLayoutFor, archRx } from './arches';
import { sidePanel } from './draw';
import { ARCH_LIP_BOTTOM, SKIRT_H } from './constants';
import { VanEnd, endSectionX, endZ, flankEnd, halfWidth, shellRowHeights } from './surface';

const SPLIT_CLEARANCE = 0.03;
const ARCH_FLOOR_ROWS = [0.06, 0.12];

function endSection(d: Dims, end: VanEnd, y: number): Pt3[] {
  return endSectionX(d, end, y).map((x): Pt3 => [x, y, endZ(d, end, x, y)]);
}

function fan(edge: readonly Pt3[], center: Pt3, target: Vec3): THREE.BufferGeometry {
  return orientLoft(loftSurface([edge, edge.map(() => center)]), target, 1);
}

function setFlankNormals(geo: THREE.BufferGeometry, d: Dims, top: number | null): void {
  const pos = geo.getAttribute('position');
  const normals = geo.getAttribute('normal');
  const normal = new THREE.Vector3();
  const eps = 0.0001;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    if (top !== null && Math.abs(y - top) < 1e-6) {
      normals.setXYZ(i, 0, 1, 0);
      continue;
    }
    if (Math.abs(x) < halfWidth(d, y) - 1e-6) continue;
    const slope = (halfWidth(d, y + eps) - halfWidth(d, y - eps)) / (2 * eps);
    normal.set(Math.sign(x), -slope, 0).normalize();
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
}

function weldJoin(a: THREE.BufferGeometry, b: THREE.BufferGeometry, y: number): void {
  const key = (pos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number): string =>
    `${pos.getX(i).toFixed(4)}|${pos.getZ(i).toFixed(4)}`;
  const sums = new Map<string, THREE.Vector3>();
  const rows = (geo: THREE.BufferGeometry): number[] => {
    const pos = geo.getAttribute('position');
    return Array.from({ length: pos.count }, (_, i) => i).filter((i) => Math.abs(pos.getY(i) - y) < 1e-6);
  };
  for (const geo of [a, b]) {
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    for (const i of rows(geo)) {
      const sum = sums.get(key(pos, i)) ?? new THREE.Vector3();
      sums.set(key(pos, i), sum.add(new THREE.Vector3().fromBufferAttribute(nor, i)));
    }
  }
  for (const geo of [a, b]) {
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    for (const i of rows(geo)) {
      const n = sums.get(key(pos, i))!.clone().normalize();
      nor.setXYZ(i, n.x, n.y, n.z);
    }
  }
}

function bottomPlate(outline: readonly Pt[], y: number): THREE.BufferGeometry {
  const geo = new THREE.ShapeGeometry(new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, z))));
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i), y, pos.getY(i));
  geo.computeVertexNormals();
  return orientLoft(geo, [0, y - 1, 0], 1);
}

export function addShell(body: PartBin, d: Dims, slots: readonly StylizedWheelSlot[], steerMax: number): void {
  const arches = archLayoutFor(d, slots, steerMax);
  const wall = Math.min(d.shellX - 0.1, ...arches.map((arch) => arch.innerWallX));
  const split = Math.max(...arches.flatMap((arch) => arch.outline.map(([, y]) => y))) + SPLIT_CLEARANCE;
  const flankPoints = (side: VanEnd): Pt[] => arches
    .filter((arch) => arch.side === side)
    .sort((a, b) => a.z - b.z)
    .flatMap((arch) => arch.outline);
  const right = flankPoints(1);
  const left = flankPoints(-1);
  const section = (y: number, lower?: number): Pt3[] => {
    const rear = endSection(d, -1, y);
    const front = endSection(d, 1, y).reverse();
    if (lower === undefined) return [...rear, ...front];
    const flank = (points: readonly Pt[], side: VanEnd): Pt3[] => points.map(([z, floor]): Pt3 => {
      const at = THREE.MathUtils.lerp(floor, split, lower);
      return [side * halfWidth(d, at), at, z];
    });
    return [...rear, ...flank(right, 1), ...front, ...flank(left, -1).reverse()];
  };

  const heights = shellRowHeights(d);
  const lowerT = [...ARCH_FLOOR_ROWS, ...heights.filter((y) => y < split).map((y) => (y - d.bottom) / (split - d.bottom)), 1]
    .sort((a, b) => a - b)
    .filter((t, i, all) => i === 0 || t - all[i - 1] > 0.004);
  const lowerRows = lowerT.map((t) => section(THREE.MathUtils.lerp(d.bottom, split, t), t));
  const upperRows = [split, ...heights.filter((y) => y > split + 0.004)].map((y) => section(y));
  const inside: Vec3 = [0, d.belt, 0];
  const lower = loftClosedSections(lowerRows, inside);
  const upper = loftClosedSections(upperRows, inside);
  setFlankNormals(lower, d, null);
  setFlankNormals(upper, d, d.roofY);
  weldJoin(lower, upper, split);
  body.add(lower, C.paint);
  body.add(upper, C.paint);
  const roof = upperRows[upperRows.length - 1];
  const roofZ = (flankEnd(d, 1, d.roofY) + flankEnd(d, -1, d.roofY)) / 2;
  body.add(fan([...roof, roof[0]], [0, d.roofY, roofZ], [0, d.hgt + 1, roofZ]), C.paint);

  for (const arch of arches) {
    const edge = arch.outline.map(([z, y]): Pt3 => [arch.side * halfWidth(d, y), y, z]);
    const inner = arch.outline.map(([z, y]): Pt3 => [arch.side * arch.innerWallX, y, z]);
    body.add(orientLoft(loftSurface([edge, inner]), [arch.side * (d.shellX + arch.innerWallX) / 2, arch.cy, arch.z], 1), C.paint);
  }

  const y = d.bottom;
  const plan = (end: VanEnd): Pt[] => endSection(d, end, y).map(([x, , z]): Pt => [x, z]);
  const notch = (side: VanEnd): Pt[] => {
    const own = arches.filter((arch) => arch.side === side).sort((a, b) => a.z - b.z);
    const hw = side * halfWidth(d, y);
    const points = own.flatMap((arch): Pt[] => {
      const z0 = arch.outline[0][0];
      const z1 = arch.outline[arch.outline.length - 1][0];
      return [[hw, z0], [side * wall, z0], [side * wall, z1], [hw, z1]];
    });
    return side > 0 ? points : points.reverse();
  };
  body.add(bottomPlate([...plan(-1), ...notch(1), ...plan(1).reverse(), ...notch(-1)], y), C.paint);
}

/** Nervuras transversais do teto, como as de uma van de teto frisado. */
export function addRoofRibs(body: PartBin, d: Dims): void {
  const z0 = d.rearSurf + 0.42;
  const z1 = d.roofFrontZ - 0.34;
  const span = z1 - z0;
  if (span <= 0.5) return;
  const halfWidth = d.shellX - 0.12;
  for (let i = 0; i < 4; i++) {
    const z = z0 + (span * (i + 0.5)) / 4;
    addChamfer(body, C.paint, [0, d.roofY + 0.008, z], [2 * halfWidth, 0.018, 0.10], 0.009);
  }
}

export function archSpans(slots: readonly StylizedWheelSlot[], steerMax: number): Pt[] {
  const spans: Pt[] = [];
  for (const slot of slots) {
    const half = archRx(slot, steerMax) + ARCH_LIP_BOTTOM;
    const lo = slot.z - half;
    const hi = slot.z + half;
    if (!spans.some(([a, b]) => Math.abs(a - lo) < 1e-6 && Math.abs(b - hi) < 1e-6)) spans.push([lo, hi]);
  }
  return spans.sort((a, b) => a[0] - b[0]);
}

export function freeSpans(lo: number, hi: number, blocked: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  let cursor = lo;
  for (const [a, b] of blocked) {
    if (b <= cursor || a >= hi) continue;
    if (a > cursor) out.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (cursor < hi) out.push([cursor, hi]);
  return out;
}

export function addSkirt(trim: PartBin, d: Dims, slots: readonly StylizedWheelSlot[], steerMax: number): void {
  const spans = freeSpans(-d.half + 0.16, d.half - 0.16, archSpans(slots, steerMax));
  const top = d.bottom + SKIRT_H;
  for (const side of SIDES) {
    for (const [a, b] of spans) {
      if (b - a < 0.05) continue;
      sidePanel(trim, C.skirt, side, d.l1, 0.03, a, b, d.bottom - 0.01, top - 0.04);
      sidePanel(trim, C.skirtStrip, side, d.l1 + 0.006, 0.03, a, b, top - 0.04, top);
    }
  }
}
