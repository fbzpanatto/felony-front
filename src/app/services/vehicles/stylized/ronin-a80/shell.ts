import * as THREE from 'three';
import { Pt, Pt3, StylizedWheelSlot, Vec3 } from '../types';
import { PartBin, loftSurface, orientLoft } from '../kit';
import { loftClosedSections } from '../section-loft';
import { C } from '../passenger/materials';
import { archLayoutFor } from './arches';
import { BELT, BOTTOM, ROOF_Y, SPLIT_CLEARANCE } from './constants';
import { End, endSectionX, endZ, flankEnd, halfWidth, shellRowHeights } from './surface';

const ARCH_FLOOR_ROWS = [0.06, 0.12];
const END_GAP = 0.004;

function endSection(end: End, y: number): Pt3[] {
  return endSectionX(end, y).map((x): Pt3 => [x, y, endZ(end, x, y)]);
}

function fan(edge: readonly Pt3[], center: Pt3, target: Vec3): THREE.BufferGeometry {
  return orientLoft(loftSurface([edge, edge.map(() => center)]), target, 1);
}

/** Flank vertices take the normal of the halfWidth slope, so the end corners and the flank shade as one surface. */
function setFlankNormals(geo: THREE.BufferGeometry, top: number | null): void {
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
    if (Math.abs(x) < halfWidth(y) - 1e-6) continue;
    const slope = (halfWidth(y + eps) - halfWidth(y - eps)) / (2 * eps);
    normal.set(Math.sign(x), -slope, 0).normalize();
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
}

function weldJoin(a: THREE.BufferGeometry, b: THREE.BufferGeometry, y: number): void {
  const key = (pos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number): string => `${pos.getX(i).toFixed(4)}|${pos.getZ(i).toFixed(4)}`;
  const onRow = (geo: THREE.BufferGeometry): number[] => {
    const pos = geo.getAttribute('position');
    return Array.from({ length: pos.count }, (_, i) => i).filter((i) => Math.abs(pos.getY(i) - y) < 1e-6);
  };
  const sums = new Map<string, THREE.Vector3>();
  for (const geo of [a, b]) {
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    for (const i of onRow(geo)) sums.set(key(pos, i), (sums.get(key(pos, i)) ?? new THREE.Vector3()).add(new THREE.Vector3().fromBufferAttribute(nor, i)));
  }
  for (const geo of [a, b]) {
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    for (const i of onRow(geo)) {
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

export function addShell(body: PartBin, slots: readonly StylizedWheelSlot[], steerMax: number): void {
  const arches = archLayoutFor(slots, steerMax);
  const wall = Math.min(...arches.map((arch) => arch.innerWallX));
  const split = Math.max(...arches.flatMap((arch) => arch.outline.map(([, y]) => y))) + SPLIT_CLEARANCE;
  const flankPoints = (side: End): Pt[] => arches.filter((a) => a.side === side).sort((a, b) => a.z - b.z).flatMap((a) => a.outline);
  const right = flankPoints(1);
  const left = flankPoints(-1);
  const section = (y: number, lower?: number): Pt3[] => {
    const rear = endSection(-1, y);
    const front = endSection(1, y).reverse();
    if (lower === undefined) return [...rear, ...front];
    const flank = (points: readonly Pt[], side: End): Pt3[] => points.map(([z, floor]): Pt3 => {
      const at = THREE.MathUtils.lerp(floor, split, lower);
      return [side * halfWidth(at), at, THREE.MathUtils.clamp(z, flankEnd(-1, at) + END_GAP, flankEnd(1, at) - END_GAP)];
    });
    return [...rear, ...flank(right, 1), ...front, ...flank(left, -1).reverse()];
  };

  const heights = shellRowHeights();
  const lowerT = [...ARCH_FLOOR_ROWS, ...heights.filter((y) => y < split).map((y) => (y - BOTTOM) / (split - BOTTOM)), 1]
    .sort((a, b) => a - b)
    .filter((t, i, all) => i === 0 || t - all[i - 1] > 0.004);
  const lowerRows = lowerT.map((t) => section(THREE.MathUtils.lerp(BOTTOM, split, t), t));
  const upperRows = [split, ...heights.filter((y) => y > split + 0.004)].map((y) => section(y));
  const inside: Vec3 = [0, BELT, 0];
  const lower = loftClosedSections(lowerRows, inside);
  const upper = loftClosedSections(upperRows, inside);
  setFlankNormals(lower, null);
  setFlankNormals(upper, ROOF_Y);
  weldJoin(lower, upper, split);
  body.add(lower, C.paint);
  body.add(upper, C.paint);
  const roof = upperRows[upperRows.length - 1];
  const roofZ = (flankEnd(1, ROOF_Y) + flankEnd(-1, ROOF_Y)) / 2;
  body.add(fan([...roof, roof[0]], [0, ROOF_Y, roofZ], [0, ROOF_Y + 1, roofZ]), C.paint);

  for (const arch of arches) {
    const edge = arch.outline.map(([z, y]): Pt3 => [arch.side * halfWidth(y), y, z]);
    const inner = arch.outline.map(([z, y]): Pt3 => [arch.side * arch.innerWallX, y, z]);
    body.add(orientLoft(loftSurface([edge, inner]), [arch.side * (halfWidth(arch.cy) + arch.innerWallX) / 2, arch.cy, arch.z], 1), C.paint);
  }

  const plan = (end: End): Pt[] => endSection(end, BOTTOM).map(([x, , z]): Pt => [x, z]);
  const notch = (side: End): Pt[] => {
    const hw = side * halfWidth(BOTTOM);
    const points = arches.filter((a) => a.side === side).sort((a, b) => a.z - b.z).flatMap((a): Pt[] => {
      const z0 = a.outline[0][0];
      const z1 = a.outline[a.outline.length - 1][0];
      return [[hw, z0], [side * wall, z0], [side * wall, z1], [hw, z1]];
    });
    return side > 0 ? points : points.reverse();
  };
  body.add(bottomPlate([...plan(-1), ...notch(1), ...plan(1).reverse(), ...notch(-1)], BOTTOM), C.paint);
}
