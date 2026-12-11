import * as THREE from 'three';
import { Pt } from '../types';
import { PartBin, addBox } from '../kit';
import { positionPoints } from '../../shared/shared';
import { Dims } from './dims';
import { BACKING } from './materials';
import { BusEnd, endSurfaceZ, flankSurfaceX, shellHalfWidth } from './surface';
import {
  RAKE_TOP_INSET,
  RAKE_TOP_RATIO,
} from './constants';

function frontRakeZ(d: Dims, y: number): number {
  const z0 = d.frontSurf;
  const y0 = d.screenBase;
  const z1 = d.half - RAKE_TOP_INSET;
  const y1 = d.hgt * RAKE_TOP_RATIO;
  return z0 + ((y - y0) / (y1 - y0)) * (z1 - z0);
}

export function frontRake(d: Dims, yLo: number, yHi: number): [Pt, Pt] {
  return [[frontRakeZ(d, yLo), yLo], [frontRakeZ(d, yHi), yHi]];
}

type SurfaceOffset = (x: number, y: number) => number;

function bendGeometry(geo: THREE.BufferGeometry, axes: readonly [number, number, number], offset: SurfaceOffset): THREE.BufferGeometry {
  const [a, b, depth] = axes;
  const pos = geo.getAttribute('position');
  const normals = geo.getAttribute('normal');
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const eps = 0.0001;
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(normals, i);
    const u = p.getComponent(a);
    const v = p.getComponent(b);
    const slopeA = (offset(u + eps, v) - offset(u - eps, v)) / (2 * eps);
    const slopeB = (offset(u, v + eps) - offset(u, v - eps)) / (2 * eps);
    n.setComponent(a, n.getComponent(a) - n.getComponent(depth) * slopeA);
    n.setComponent(b, n.getComponent(b) - n.getComponent(depth) * slopeB);
    n.normalize();
    p.setComponent(depth, p.getComponent(depth) + offset(u, v));
    pos.setXYZ(i, p.x, p.y, p.z);
    normals.setXYZ(i, n.x, n.y, n.z);
  }
  return geo;
}

export function fitEnd(geo: THREE.BufferGeometry, d: Dims, end: BusEnd, bumper = false, recess?: SurfaceOffset): THREE.BufferGeometry {
  const base = end > 0 ? d.frontSurf : d.rearSurf;
  return bendGeometry(geo, [0, 1, 2], (x, y) => {
    const at = bumper ? x * shellHalfWidth(d, y) / (d.hw + 0.015) : x;
    return endSurfaceZ(d, end, at, y) - base - end * (recess?.(x, y) ?? 0);
  });
}

export function fitSide(geo: THREE.BufferGeometry, d: Dims, side: number): THREE.BufferGeometry {
  return bendGeometry(geo, [2, 1, 0], (z, y) => side * (flankSurfaceX(d, z, y) - d.shellX));
}

export function screenFit(d: Dims, end: BusEnd): SurfaceOffset {
  return (x, y) => endSurfaceZ(d, end, x, y) - (end > 0 ? frontRakeZ(d, y) : d.rearSurf);
}

export function rakedBox(bin: PartBin, color: number, from: Pt, to: Pt, width: number, thickness: number, off: number, fit: SurfaceOffset, x = 0): void {
  const { theta, midZ, midY, len, ny, nz } = positionPoints(from, to);
  const geo = new THREE.BoxGeometry(width, thickness, len, Math.ceil(width / 0.18), 1, Math.ceil(len / 0.4))
    .rotateX(theta)
    .translate(x, midY + ny * off, midZ + nz * off);
  bin.add(bendGeometry(geo, [0, 1, 2], fit), color);
}

export function roundedPanel(width: number, height: number, radius: number, columns: number): THREE.PlaneGeometry {
  const corner = Math.min(radius, width / 2, height / 2);
  const arcSteps = corner >= 0.10 ? 5 : corner >= 0.04 ? 3 : 2;
  const straight = Math.max(0, height - 2 * corner);
  const middleSteps = Math.max(1, Math.ceil(straight / 0.16));
  const rows = middleSteps + 2 * arcSteps;
  const geo = new THREE.PlaneGeometry(width, height, columns, rows);
  const pos = geo.getAttribute('position');
  for (let row = 0; row <= rows; row++) {
    const edge = Math.min(row, rows - row);
    const angle = (1 - edge / arcSteps) * Math.PI / 2;
    const y = edge < arcSteps
      ? Math.sign(rows / 2 - row) * (straight / 2 + corner * Math.sin(angle))
      : straight * (0.5 - (row - arcSteps) / middleSteps);
    const inset = edge < arcSteps ? corner * (1 - Math.cos(angle)) : 0;
    for (let col = 0; col <= columns; col++) {
      const index = row * (columns + 1) + col;
      pos.setXY(index, (width - 2 * inset) * (col / columns - 0.5), y);
      geo.attributes['uv'].setY(index, y / height + 0.5);
    }
  }
  return geo;
}

export function sidePanel(bin: PartBin, color: number, side: number, outerX: number, thick: number, z0: number, z1: number, y0: number, y1: number, fit?: Dims): void {
  const center = [side * (outerX - thick / 2), (y0 + y1) / 2, (z0 + z1) / 2] as const;
  if (!fit) {
    addBox(bin, color, center, [thick, y1 - y0, z1 - z0]);
    return;
  }
  const wraps = [z0, z1].some((z) => flankSurfaceX(fit, z, y1) < shellHalfWidth(fit, y1) - 0.001);
  const geo = new THREE.BoxGeometry(thick, y1 - y0, z1 - z0, 1, Math.ceil((y1 - y0) / 0.26) + 2,
    wraps ? Math.ceil((z1 - z0) / 0.14) : 1).translate(...center);
  bin.add(fitSide(geo, fit, side), color);
}

export function sidePane(
  side: number, x: number, z0: number, z1: number, y0: number, y1: number, radius: number, fit?: Dims,
): THREE.BufferGeometry {
  const height = y1 - y0, width = z1 - z0;
  const geo = roundedPanel(width, height, radius, fit ? Math.ceil(width / 0.15) : 1);
  geo.rotateY(side * Math.PI / 2).translate(side * x, (y0 + y1) / 2, (z0 + z1) / 2);
  return fit ? fitSide(geo, fit, side) : geo;
}

export function sideGlass(
  backing: PartBin, glass: PartBin, side: number, x: number, gap: number,
  z0: number, z1: number, y0: number, y1: number, fit?: Dims,
): void {
  const geo = sidePane(side, x, z0, z1, y0, y1, 0.055, fit);
  const liner = fit ? geo.toNonIndexed() : geo.clone().translate(-side * gap, 0, 0);
  if (fit) {
    const pos = liner.getAttribute('position');
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const inward = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i);
      b.fromBufferAttribute(pos, i + 1).sub(a);
      c.fromBufferAttribute(pos, i + 2).sub(a);
      inward.crossVectors(b, c).normalize().multiplyScalar(-gap);
      for (let k = i; k < i + 3; k++) {
        pos.setXYZ(k, pos.getX(k) + inward.x, pos.getY(k) + inward.y, pos.getZ(k) + inward.z);
      }
    }
  }
  backing.add(liner, BACKING.interior);
  glass.add(geo, 0xffffff);
}
