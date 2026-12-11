import * as THREE from 'three';
import { Pt } from '../types';
import { PartBin, addBox } from '../kit';
import { positionPoints } from '../../shared/shared';
import { Dims } from './dims';
import { EMBED } from './constants';

export function rakedBox(bin: PartBin, color: number, from: Pt, to: Pt, width: number, thickness: number, off: number, x: number = 0): void {
  const { theta, midZ, midY, len, ny, nz } = positionPoints(from, to);
  const geo = new THREE.BoxGeometry(width, thickness, len)
    .rotateX(theta)
    .translate(x, midY + ny * off, midZ + nz * off);
  bin.add(geo, color);
}

export function onFront(bin: PartBin, color: number, d: Dims, x: number, y: number, w: number, h: number, off: number): void {
  addBox(bin, color, [x, y, d.cabFront + (off - EMBED) / 2], [w, h, off + EMBED]);
}

export function onBoxRear(bin: PartBin, color: number, d: Dims, x: number, y: number, w: number, h: number, off: number): void {
  addBox(bin, color, [x, y, d.boxRear - (off - EMBED) / 2], [w, h, off + EMBED]);
}

export function sidePanel(bin: PartBin, color: number, side: number, outerX: number, thick: number, z0: number, z1: number, y0: number, y1: number): void {
  addBox(bin, color, [side * (outerX - thick / 2), (y0 + y1) / 2, (z0 + z1) / 2], [thick, y1 - y0, z1 - z0]);
}
