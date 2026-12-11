import * as THREE from 'three';
import { Pt, SIDES, StylizedWheelSlot } from '../types';
import { PartBin } from '../kit';
import { Dims } from './dims';
import { C } from './materials';
import { archRx } from './arches';
import { freeSpans, layeringFor, sideWindowRange } from './layout';
import { sideGlass, sidePane, sidePanel } from './draw';
import {
  ARCH_LIP_BOTTOM,
  BACKING_DOOR_GAP,
  BACKING_SIDE_GAP,
  DOOR_ARCH_GAP,
  PANE_TARGET,
  PILLAR_W,
  RAIL_H,
  SKIRT_H,
} from './constants';

export function doorSpans(d: Dims, slots: readonly StylizedWheelSlot[]): Pt[] {
  const zs = [...new Set(slots.map((s) => s.z))].sort((a, b) => b - a);
  const front = slots.find((s) => s.z === zs[0]);
  if (!front) return [];
  const archEnd = front.z + archRx(front) + ARCH_LIP_BOTTOM;
  const doors: Pt[] = [[archEnd + DOOR_ARCH_GAP, d.half - 0.35]];
  if (zs.length > 1) {
    const mid = (zs[0] + zs[1]) / 2;
    const halfWidth = d.len * 0.05;
    doors.push([mid - halfWidth, mid + halfWidth]);
  }
  return doors.sort((a, b) => a[0] - b[0]);
}

function addWindowSpan(trim: PartBin, backing: PartBin, glass: PartBin, d: Dims, side: number, a: number, b: number): void {
  const width = b - a;
  if (width < 0.16) return;
  const n = Math.max(1, Math.round(width / PANE_TARGET));
  const pitch = width / n;
  trim.add(sidePane(side, d.l1 - 0.002, a, b, d.belt - RAIL_H, d.winTop + RAIL_H, 0.085, d), C.frame);
  for (let k = 0; k < n; k++) {
    sideGlass(backing, glass, side, d.l1 + 0.016, BACKING_SIDE_GAP,
      a + k * pitch + PILLAR_W / 2, a + (k + 1) * pitch - PILLAR_W / 2, d.belt + RAIL_H, d.winTop - RAIL_H, d);
  }
  if (side < 0) {
    trim.add(sidePane(side, d.l1 + 0.012, a + 0.06, a + 0.93,
      d.winTop - 0.005, d.winTop + 0.135, 0.036, d), C.signHousing);
  }
}

export function addSideWindows(trim: PartBin, backing: PartBin, glass: PartBin, d: Dims, doors: readonly Pt[]): void {
  const [lo, hi] = sideWindowRange(d);
  for (const side of SIDES) {
    const blocked = side > 0 ? doors : [];
    for (const [a, b] of freeSpans(lo, hi, blocked)) addWindowSpan(trim, backing, glass, d, side, a, b);
  }
}

export function addDoor(trim: PartBin, backing: PartBin, glass: PartBin, d: Dims, z0: number, z1: number): void {
  const layer = layeringFor(d);
  const fit = z1 > sideWindowRange(d)[1] ? d : undefined;
  const yLo = d.bottom + SKIRT_H;
  const zc = (z0 + z1) / 2;
  const leafTop = yLo + 0.74;
  sidePanel(trim, C.frame, 1, layer.doorFrameOuterX, 0.03, z0, z1, yLo, d.winTop, fit);
  sidePanel(trim, C.pillar, 1, d.hw, 0.02, z0, z1, d.winTop - RAIL_H, d.winTop + RAIL_H, fit);
  const leaves: Pt[] = [[z0 + 0.05, zc - 0.01], [zc + 0.01, z1 - 0.05]];
  for (const [a, b] of leaves) {
    sidePanel(trim, C.leaf, 1, layer.doorLeafOuterX, 0.02, a, b, yLo + 0.04, leafTop, fit);
    sideGlass(backing, glass, 1, layer.doorLeafOuterX, BACKING_DOOR_GAP,
      a, b, leafTop, d.winTop - RAIL_H, fit);
  }
  sidePanel(trim, C.step, 1, layer.doorLeafOuterX + 0.006, 0.012, z0 + 0.04, z1 - 0.04, yLo + 0.005, yLo + 0.05, fit);
}
