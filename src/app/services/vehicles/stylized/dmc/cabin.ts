import * as THREE from 'three';
import { Pt, SIDES } from '../types';
import { PartBin, cubicSamples, profileTopAt, quadSamples, roundCorners } from '../kit';
import { C, GLASS_TINT } from '../passenger/materials';
import { addHandle, GreenhouseConfig, ScreenSpec } from '../classic/cabin';
import { sidePolygon } from '../passenger/draw';
import { BELT_Y, CABIN_BEVEL, Dims } from './dims';

const FLOOR_Y = 0.755;
const TUMBLEHOME = 0.095;
const ROOF_Y = 1.215;
const ROOF_SPAN = ROOF_Y - BELT_Y;
const WS_BASE: Pt = [0.95, 0.822];
const WS_TOP: Pt = [0.15, 1.19];
const BL_TOP: Pt = [-0.45, 1.20];
const BL_BASE: Pt = [-1.62, 0.905];
const SILL_Y = 0.875;
const TOP_DROP = 0.05;
const A_GAP = 0.10;
const C_GAP = 0.14;
const B_PILLAR_Z = -0.40;
const B_PILLAR_W = 0.045;

function towards(from: Pt, to: Pt, dist: number): Pt {
  const len = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  return [from[0] + ((to[0] - from[0]) * dist) / len, from[1] + ((to[1] - from[1]) * dist) / len];
}

function lineZ(a: Pt, b: Pt, y: number): number {
  return a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
}

export function cabinProfile(): Pt[] {
  const p1 = towards(WS_TOP, WS_BASE, 0.13);
  const q1: Pt = [0.02, 1.20];
  const q2: Pt = [-0.34, 1.20];
  const p2 = towards(BL_TOP, BL_BASE, 0.14);
  const peak: Pt = [-0.18, ROOF_Y];
  return [
    [lineZ(WS_BASE, WS_TOP, FLOOR_Y), FLOOR_Y],
    p1,
    ...quadSamples(p1, WS_TOP, q1, 4),
    ...cubicSamples(q1, [-0.08, 1.214], [-0.14, ROOF_Y], peak, 6),
    ...cubicSamples(peak, [-0.26, ROOF_Y], [-0.36, 1.212], q2, 6),
    ...quadSamples(q2, BL_TOP, p2, 4),
    BL_BASE,
    [lineZ(BL_BASE, BL_TOP, FLOOR_Y), FLOOR_Y],
  ];
}

function windows(profile: readonly Pt[]): Pt[][] {
  const top = (z: number): Pt => [z, profileTopAt(profile, z) - TOP_DROP];
  const frontZ = (y: number): number => lineZ(WS_BASE, WS_TOP, y) - A_GAP;
  const rearZ = (y: number): number => lineZ(BL_BASE, BL_TOP, y) + C_GAP;
  return [
    [[frontZ(SILL_Y), SILL_Y], top(0.74), top(0.34), top(-0.02), top(-0.30), [B_PILLAR_Z + B_PILLAR_W / 2, SILL_Y]],
    [[B_PILLAR_Z - B_PILLAR_W / 2, SILL_Y], top(-0.44), top(-0.60), top(-0.74), [rearZ(SILL_Y), SILL_Y]],
  ];
}

function screens(d: Dims): ScreenSpec[] {
  const half = d.cabHW - CABIN_BEVEL - 0.065;
  return [
    {
      from: towards(WS_BASE, WS_TOP, 0.03),
      to: towards(towards(WS_TOP, WS_BASE, 0.16), WS_BASE, 0.02),
      halfFrom: half, halfTo: half - 0.05, crown: 0.012,
      tint: GLASS_TINT.screen, outside: [0, 3, 5],
    },
    {
      from: [-1.52, 0.945],
      to: [-0.51, 1.175],
      halfFrom: 0.79, halfTo: 0.71, crown: 0.010,
      tint: GLASS_TINT.rear, outside: [0, 3, -5],
    },
  ];
}

/** Persianas sobre o vidro traseiro, a assinatura visual do DeLorean. */
function louvres(trim: PartBin): void {
  const from: Pt = [-1.56, 0.93];
  const to: Pt = [-0.54, 1.17];
  const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
  for (let i = 0; i < 6; i++) {
    const t = 0.06 + (i / 6) * 0.9;
    const z = from[0] + (to[0] - from[0]) * t;
    const y = from[1] + (to[1] - from[1]) * t + 0.012;
    const blade = new THREE.BoxGeometry(1.42, 0.016, 0.075);
    blade.rotateY(0);
    blade.rotateX(-angle);
    blade.translate(0, y, z);
    trim.add(blade, C.skirt);
  }
  void len;
}

function cabinDetails(trim: PartBin, d: Dims): void {
  louvres(trim);
  for (const side of SIDES) {
    addHandle(trim, side, d.shellX + 0.006, -0.30, -0.10, 0.735, 0.765);
    sidePolygon(trim, side, d.shellX + 0.005, roundCorners([[0.86, 0.80], [0.98, 0.80], [0.98, 0.86], [0.86, 0.86]], 0.012, 3), C.rubber);
  }
}

export const DMC_GREENHOUSE: GreenhouseConfig = {
  beltY: BELT_Y,
  floorY: FLOOR_Y,
  cabHW: 0.885,
  bevel: CABIN_BEVEL,
  tumblehome: TUMBLEHOME,
  roofSpan: ROOF_SPAN,
  profile: () => cabinProfile(),
  windows: (_d, profile) => windows(profile),
  screens: (d) => screens(d),
  pillars: (_d, profile) => [{
    from: [B_PILLAR_Z, SILL_Y - 0.02],
    to: [B_PILLAR_Z, profileTopAt(profile, B_PILLAR_Z) - TOP_DROP + 0.012],
    width: B_PILLAR_W,
    depth: 0.03,
  }],
  windowRadius: 0.04,
  rubber: 0.012,
  details: (_body, trim, _glass, d) => cabinDetails(trim, d),
  mirrors: (d) => [{ z: 0.82, y: 0.92, x: d.hw - 0.05, size: [0.10, 0.07, 0.15] }],
};
