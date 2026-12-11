import * as THREE from 'three';
import { Pt } from '../types';
import { PartBin, addBox, sideShape } from '../kit';
import { positionPoints } from '../../shared/shared';

export function sidePanel(bin: PartBin, color: number, side: number, outerX: number, thick: number, z0: number, z1: number, y0: number, y1: number): void {
  addBox(bin, color, [side * (outerX - thick / 2), (y0 + y1) / 2, (z0 + z1) / 2], [thick, y1 - y0, z1 - z0]);
}

export function sidePlane(bin: PartBin, side: number, x: number, z0: number, z1: number, y0: number, y1: number, color: number): void {
  const geo = new THREE.PlaneGeometry(z1 - z0, y1 - y0).rotateY((side * Math.PI) / 2).translate(side * x, (y0 + y1) / 2, (z0 + z1) / 2);
  bin.add(geo, color);
}

export function sidePolygon(bin: PartBin, side: number, x: number, points: readonly Pt[], color: number): void {
  bin.add(sideShape(points, side * x, side), color);
}

export function rakedBox(bin: PartBin, color: number, from: Pt, to: Pt, width: number, thickness: number, off: number, x: number = 0): void {
  const { theta, midZ, midY, len, ny, nz } = positionPoints(from, to);
  const geo = new THREE.BoxGeometry(width, thickness, len)
    .rotateX(theta)
    .translate(x, midY + ny * off, midZ + nz * off);
  bin.add(geo, color);
}

export function rakedPlane(bin: PartBin, color: number, from: Pt, to: Pt, width: number, off: number, x: number = 0): void {
  const { midZ, midY, len, ny, nz } = positionPoints(from, to);
  const geo = new THREE.PlaneGeometry(width, len)
    .rotateX(Math.atan2(-ny, nz))
    .translate(x, midY + ny * off, midZ + nz * off);
  bin.add(geo, color);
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
