import * as THREE from 'three';
import { Pt, Pt3, SIDES, Vec3 } from '../types';
import { PartBin, loftSurface, orientLoft, roundCorners } from '../kit';
import { BACKING, GLASS_TINT } from './materials';
import { rakedBox, sidePolygon } from './draw';

const LAYER_STEP_BACK = 0.012;
const LAYER_STEP_FRAME = 0.004;
const LAYER_STEP_GLASS = 0.002;
const CORNER_DIVISIONS = 4;

export interface GlassLayers {
  backing: number;
  frame: number;
  glass: number;
}

/** Backing < frame < glass, each at least 0.004 apart so depth precision never merges them. */
export function glassLayers(outerX: number): GlassLayers {
  return {
    backing: outerX - LAYER_STEP_BACK,
    frame: outerX - LAYER_STEP_FRAME,
    glass: outerX + LAYER_STEP_GLASS,
  };
}

function signedArea(points: readonly Pt[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [z0, y0] = points[i];
    const [z1, y1] = points[(i + 1) % points.length];
    sum += z0 * y1 - z1 * y0;
  }
  return sum / 2;
}

export function offsetOutline(points: readonly Pt[], amount: number): Pt[] {
  const n = points.length;
  const dir = signedArea(points) >= 0 ? 1 : -1;
  const edgeNormal = (a: Pt, b: Pt): Pt => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(dir * (b[1] - a[1])) / len, (-dir * (b[0] - a[0])) / len];
  };
  return points.map((cur, i): Pt => {
    const n0 = edgeNormal(points[(i - 1 + n) % n], cur);
    const n1 = edgeNormal(cur, points[(i + 1) % n]);
    const mx = n0[0] + n1[0];
    const my = n0[1] + n1[1];
    const k = 1 + n0[0] * n1[0] + n0[1] * n1[1];
    if (k < 1e-6) return [cur[0] + n0[0] * amount, cur[1] + n0[1] * amount];
    return [cur[0] + (mx / k) * amount, cur[1] + (my / k) * amount];
  });
}

export interface SideWindowOptions {
  outerX: number;
  radius: number;
  rubber: number;
  frameColor: number;
  tint?: number;
}

export function addSideWindow(trim: PartBin, glass: PartBin, outline: readonly Pt[], o: SideWindowOptions): void {
  const layers = glassLayers(o.outerX);
  const pane = roundCorners(outline, o.radius, CORNER_DIVISIONS);
  const frame = roundCorners(offsetOutline(outline, o.rubber), o.radius + o.rubber, CORNER_DIVISIONS);
  for (const side of SIDES) {
    sidePolygon(trim, side, layers.backing, frame, BACKING.interior);
    sidePolygon(trim, side, layers.frame, frame, o.frameColor);
    sidePolygon(glass, side, layers.glass, pane, o.tint ?? GLASS_TINT.side);
  }
}

/** Pillar mirrored on both flanks; raked for A/C, same z for a vertical B. `visible` is the width seen from the side. */
export function addPillar(bin: PartBin, color: number, from: Pt, to: Pt, visible: number, depth: number, x: number): void {
  for (const side of SIDES) rakedBox(bin, color, from, to, depth, visible, 0, side * x);
}

export interface CurvedPaneOptions {
  from: Pt;
  to: Pt;
  halfWidthFrom: number;
  halfWidthTo: number;
  crown: number;
  rows: number;
  cols: number;
}

export function crownedRows(o: CurvedPaneOptions): Pt3[][] {
  const dz = o.to[0] - o.from[0];
  const dy = o.to[1] - o.from[1];
  const len = Math.hypot(dz, dy) || 1;
  const nz = dy / len;
  const ny = -dz / len;
  const rows: Pt3[][] = [];
  for (let i = 0; i <= o.rows; i++) {
    const t = i / o.rows;
    const hw = o.halfWidthFrom + (o.halfWidthTo - o.halfWidthFrom) * t;
    const row: Pt3[] = [];
    for (let j = 0; j <= o.cols; j++) {
      const u = (j / o.cols) * 2 - 1;
      const bulge = o.crown * (1 - u * u);
      row.push([u * hw, o.from[1] + dy * t + ny * bulge, o.from[0] + dz * t + nz * bulge]);
    }
    rows.push(row);
  }
  return rows;
}

export function addCurvedPane(bin: PartBin, color: number, rows: readonly (readonly Pt3[])[], off: number, outside: Vec3): void {
  const geo = orientLoft(loftSurface(rows), outside, 1);
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(nor, i);
    pos.setXYZ(i, pos.getX(i) + v.x * off, pos.getY(i) + v.y * off, pos.getZ(i) + v.z * off);
  }
  bin.add(geo, color);
}
