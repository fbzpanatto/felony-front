import * as THREE from 'three';
import { Pt } from '../types';
import { PartBin, addBox, sideShape } from '../kit';
import { positionPoints } from '../../shared/shared';
import { Dims } from './constants';
import { BACKING } from './materials';
import { EMBED } from './constants';

export function onFront(bin: PartBin, color: number, d: Dims, x: number, y: number, w: number, h: number, off: number): void {
  addBox(bin, color, [x, y, d.frontSurf + (off - EMBED) / 2], [w, h, off + EMBED]);
}

export function onRear(bin: PartBin, color: number, d: Dims, x: number, y: number, w: number, h: number, off: number): void {
  addBox(bin, color, [x, y, d.rearSurf - (off - EMBED) / 2], [w, h, off + EMBED]);
}

export function onRearAt(bin: PartBin, color: number, d: Dims, z: number, x: number, y: number, w: number, h: number, off: number): void {
  addBox(bin, color, [x, y, z - (off - EMBED) / 2], [w, h, off + EMBED]);
}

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

export function sideBacking(bin: PartBin, side: number, x: number, points: readonly Pt[]): void {
  sidePolygon(bin, side, x, points, BACKING.interior);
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

/** Caixa girada no plano XZ, para para-choques que dobram o canto. */
export function wrapBox(bin: PartBin, color: number, c: readonly [number, number, number], s: readonly [number, number, number], angleY: number): void {
  const geo = new THREE.BoxGeometry(s[0], s[1], s[2]).rotateY(angleY).translate(c[0], c[1], c[2]);
  bin.add(geo, color);
}

export function lerpZ(from: Pt, to: Pt, y: number): number {
  const t = (y - from[1]) / (to[1] - from[1]);
  return from[0] + (to[0] - from[0]) * t;
}

/** Flat strip of constant width along a closed side outline, facing out of the flank. */
export function sideRibbon(points: readonly Pt[], x: number, side: number, width: number): THREE.BufferGeometry {
  const n = points.length;
  const normal = (a: Pt, b: Pt): Pt => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
  };
  const offset = points.map((cur, i): [Pt, Pt] => {
    const n0 = normal(points[(i + n - 1) % n], cur);
    const n1 = normal(cur, points[(i + 1) % n]);
    const mz = n0[0] + n1[0];
    const my = n0[1] + n1[1];
    const len = Math.hypot(mz, my) || 1;
    const scale = width / 2 / Math.max(0.5, (mz * n1[0] + my * n1[1]) / len);
    const dz = (mz / len) * scale;
    const dy = (my / len) * scale;
    return [[cur[0] - dz, cur[1] - dy], [cur[0] + dz, cur[1] + dy]];
  });
  const positions: number[] = [];
  for (let i = 0; i < n; i++) {
    const [a0, a1] = offset[i];
    const [b0, b1] = offset[(i + 1) % n];
    for (const [z, y] of [a0, b1, b0, a0, a1, b1]) positions.push(side * x, y, z);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  const normals = geo.getAttribute('normal');
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i += 3) {
    if (normals.getX(i) * side >= 0) continue;
    for (const attr of [pos, normals]) {
      const v = [attr.getX(i + 1), attr.getY(i + 1), attr.getZ(i + 1)];
      attr.setXYZ(i + 1, attr.getX(i + 2), attr.getY(i + 2), attr.getZ(i + 2));
      attr.setXYZ(i + 2, v[0], v[1], v[2]);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/** Offsets a convex-ish outline inward by `by` (negative grows it). */
export function inset(points: readonly Pt[], by: number): Pt[] {
  const cx = points.reduce((sum, [x]) => sum + x, 0) / points.length;
  const cy = points.reduce((sum, [, y]) => sum + y, 0) / points.length;
  const n = points.length;
  const inward = (a: Pt, b: Pt): Pt => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / len;
    const ny = (b[0] - a[0]) / len;
    return (cx - a[0]) * nx + (cy - a[1]) * ny >= 0 ? [nx, ny] : [-nx, -ny];
  };
  return points.map((cur, i): Pt => {
    const n0 = inward(points[(i + n - 1) % n], cur);
    const n1 = inward(cur, points[(i + 1) % n]);
    const mx = n0[0] + n1[0];
    const my = n0[1] + n1[1];
    const len = Math.hypot(mx, my) || 1;
    const scale = by / Math.max(0.5, (mx * n1[0] + my * n1[1]) / len);
    return [cur[0] + (mx / len) * scale, cur[1] + (my / len) * scale];
  });
}

export function sideSlab(outer: readonly Pt[], holes: readonly (readonly Pt[])[], xOuter: number, depth: number, side: number): THREE.BufferGeometry {
  const flip = (points: readonly Pt[]): THREE.Vector2[] => points.map(([z, y]) => new THREE.Vector2(side * z, y));
  const shape = new THREE.Shape(flip(outer));
  for (const hole of holes) shape.holes.push(new THREE.Path(flip(hole)));
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1, curveSegments: 1 })
    .rotateY((-side * Math.PI) / 2)
    .translate(side * xOuter, 0, 0);
}
