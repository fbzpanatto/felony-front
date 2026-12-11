import * as THREE from 'three';
import { Pt, SIDES, Vec3 } from '../types';
import { Carve, PartBin, addBox, addChamfer, chamferBox, cubicSamples, profileTopAt, quadSamples } from '../kit';
import { WheelArch } from '../arches';
import { C, GLASS_TINT } from '../passenger/materials';
import { roundedSlab } from '../passenger/shell';
import { freeSpans, rakedPlane, sidePanel } from '../passenger/draw';
import { addCurvedPane, addPillar, addSideWindow, crownedRows } from '../passenger/glass';
import { tumblehomeCarve as kitTumblehome } from '../passenger/carves';
import { BELT_Y, CABIN_BEVEL, CABIN_REAR_Z, Dims, ROOF_FRONT_Z, ROOF_PEAK_Z, ROOF_REAR_Z } from './dims';

export const TAXI_YELLOW = 0xffd23f;
const TAXI_NAVY = 0x0f2a4a;
const TAXI_WHITE = 0xffffff;
const TAXI_GREEN = 0x008844;

const FLOOR_Y = 0.90;
const TUMBLEHOME = 0.125;
const WS_BASE: Pt = [0.98, 1.0];
const WS_TOP: Pt = [ROOF_FRONT_Z, 1.44];
const BL_TOP: Pt = [ROOF_REAR_Z, 1.425];
const BL_BASE: Pt = [CABIN_REAR_Z, 0.985];
const ROOF_Y = 1.474;
const ROOF_SPAN = ROOF_Y - BELT_Y;
const SILL_Y = 1.03;
const WINDOW_TOP_DROP = 0.09;
const A_PILLAR_GAP = 0.15;
const C_PILLAR_GAP = 0.25;
const B_PILLAR_Z = -0.20;
const B_PILLAR_WIDTH = 0.11;
const WINDOW_RADIUS = 0.05;
const WINDOW_RUBBER = 0.012;
const WINDOW_LAYER_GAP = 0.016;
const PANE_OFF = 0.008;
const PANE_CROWN = 0.02;
const FRAME_OFF = 0.004;
const SEAM_OFF = 0.006;
const DOOR_CUTS = [0.80, B_PILLAR_Z, -0.95];
const HANDLE_Z = [-0.04, -0.76];
const STRIPE_Y: Pt = [0.72, 0.84];
const BADGE_Z: Pt = [0.34, 0.50];
const SIGN_Z = 0.02;
const SIGN_BASE_H = 0.03;
const FLAP_Z = -1.28;

const TUMBLE: Carve = kitTumblehome({ beltY: BELT_Y, roofSpan: ROOF_SPAN, inward: TUMBLEHOME });

function towards(from: Pt, to: Pt, dist: number): Pt {
  const len = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  return [from[0] + ((to[0] - from[0]) * dist) / len, from[1] + ((to[1] - from[1]) * dist) / len];
}

function lineZ(a: Pt, b: Pt, y: number): number {
  return a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
}

export function cabinProfile(): Pt[] {
  const p1 = towards(WS_TOP, WS_BASE, 0.14);
  const q1: Pt = [0.14, 1.456];
  const q2: Pt = [-0.92, 1.452];
  const p2 = towards(BL_TOP, BL_BASE, 0.22);
  const peak: Pt = [ROOF_PEAK_Z, ROOF_Y];
  return [
    [lineZ(WS_BASE, WS_TOP, FLOOR_Y), FLOOR_Y],
    p1,
    ...quadSamples(p1, WS_TOP, q1, 4),
    ...cubicSamples(q1, [0.0, 1.470], [-0.18, ROOF_Y], peak, 6),
    ...cubicSamples(peak, [-0.58, ROOF_Y], [-0.78, 1.466], q2, 6),
    ...quadSamples(q2, BL_TOP, p2, 5),
    [lineZ(BL_BASE, BL_TOP, FLOOR_Y), FLOOR_Y],
  ];
}

function windowOutlines(profile: readonly Pt[]): Pt[][] {
  const top = (z: number): Pt => [z, profileTopAt(profile, z) - WINDOW_TOP_DROP];
  const frontZ = (y: number): number => lineZ(WS_BASE, WS_TOP, y) - A_PILLAR_GAP;
  const rearZ = (y: number): number => lineZ(BL_BASE, BL_TOP, y) + C_PILLAR_GAP;
  const half = B_PILLAR_WIDTH / 2;
  return [
    [[frontZ(SILL_Y), SILL_Y], top(0.24), top(0.04), top(B_PILLAR_Z + half + 0.14), top(B_PILLAR_Z + half), [B_PILLAR_Z + half, SILL_Y]],
    [[B_PILLAR_Z - half, SILL_Y], top(B_PILLAR_Z - half), top(-0.66), top(-1.10), [rearZ(SILL_Y), SILL_Y]],
  ];
}

function addScreens(trim: PartBin, glass: PartBin, d: Dims): void {
  const half = d.cabHW - CABIN_BEVEL - 0.05;
  const wsFrom = towards(WS_BASE, WS_TOP, 0.03);
  const wsTo = towards(towards(WS_TOP, WS_BASE, 0.14), WS_BASE, 0.02);
  const blTop = towards(BL_TOP, BL_BASE, 0.22);
  const blFrom = towards(blTop, BL_BASE, 0.02);
  const blTo = towards(BL_BASE, BL_TOP, 0.03);
  const screens: { from: Pt; to: Pt; tint: number; outside: Vec3 }[] = [
    { from: wsFrom, to: wsTo, tint: GLASS_TINT.screen, outside: [0, 3, 5] },
    { from: blFrom, to: blTo, tint: GLASS_TINT.rear, outside: [0, 3, -5] },
  ];
  for (const s of screens) {
    rakedPlane(trim, C.rubber, towards(s.from, s.to, -0.02), towards(s.to, s.from, -0.02), 2 * half + 0.06, FRAME_OFF);
    const rows = crownedRows({ from: s.from, to: s.to, halfWidthFrom: half, halfWidthTo: half - 0.03, crown: PANE_CROWN, rows: 4, cols: 8 });
    addCurvedPane(glass, s.tint, rows, PANE_OFF, s.outside);
  }
}

function addSideGlass(trim: PartBin, glass: PartBin, d: Dims, profile: readonly Pt[]): void {
  const outerX = d.cabHW + WINDOW_LAYER_GAP;
  for (const outline of windowOutlines(profile)) {
    addSideWindow(trim, glass, outline, { outerX, radius: WINDOW_RADIUS, rubber: WINDOW_RUBBER, frameColor: C.rubber });
  }
  const topB = profileTopAt(profile, B_PILLAR_Z) - WINDOW_TOP_DROP;
  addPillar(trim, C.pillar, [B_PILLAR_Z, SILL_Y - 0.015], [B_PILLAR_Z, topB + 0.01], B_PILLAR_WIDTH, 0.03, outerX);
}

function addSideDetails(trim: PartBin, d: Dims): void {
  const seamX = d.shellX + SEAM_OFF;
  const handleX = d.shellX + WINDOW_LAYER_GAP;
  for (const side of SIDES) {
    for (const z of DOOR_CUTS) {
      sidePanel(trim, C.seam, side, seamX, 0.008, z - 0.006, z + 0.006, d.bottom + 0.14, BELT_Y - 0.08);
    }
    for (const z of HANDLE_Z) {
      sidePanel(trim, C.handle, side, handleX, 0.02, z - 0.11, z + 0.11, 0.895, 0.93);
      sidePanel(trim, C.handleBar, side, handleX + 0.004, 0.012, z - 0.09, z + 0.09, 0.905, 0.92);
    }
  }
  const flapX = d.shellX + SEAM_OFF;
  trim.add(new THREE.CylinderGeometry(0.075, 0.075, 0.012, 20).rotateZ(Math.PI / 2).translate(-flapX + 0.004, 0.84, FLAP_Z), C.seam);
  trim.add(new THREE.CylinderGeometry(0.06, 0.06, 0.012, 20).rotateZ(Math.PI / 2).translate(-flapX - 0.002, 0.84, FLAP_Z), C.handle);
}

function addLivery(trim: PartBin, d: Dims, arches: readonly WheelArch[]): void {
  const outerX = d.shellX + 0.003;
  const blocked = arches.map((a): Pt => [a.z - a.rx - 0.02, a.z + a.rx + 0.02]);
  const spans = freeSpans(-d.rearStart + 0.1, d.frontStart - 0.1, blocked.sort((a, b) => a[0] - b[0]));
  for (const side of SIDES) {
    for (const [z0, z1] of spans) {
      if (z1 - z0 < 0.2) continue;
      sidePanel(trim, TAXI_NAVY, side, outerX, 0.006, z0, z1, STRIPE_Y[0], STRIPE_Y[1]);
    }
    sidePanel(trim, TAXI_WHITE, side, outerX + 0.004, 0.006, BADGE_Z[0], BADGE_Z[1], STRIPE_Y[0] + 0.015, STRIPE_Y[1] - 0.015);
    sidePanel(trim, TAXI_GREEN, side, outerX + 0.008, 0.006, BADGE_Z[0] + 0.035, BADGE_Z[1] - 0.035, STRIPE_Y[0] + 0.035, STRIPE_Y[1] - 0.035);
  }
}

function addRoofSign(body: PartBin, trim: PartBin, profile: readonly Pt[]): void {
  const roofY = profileTopAt(profile, SIGN_Z);
  trim.add(chamferBox([0, roofY + SIGN_BASE_H / 2 - 0.004, SIGN_Z], [0.34, SIGN_BASE_H, 0.15], 0.008), C.pillar, TUMBLE);
  body.add(chamferBox([0, roofY + SIGN_BASE_H + 0.05, SIGN_Z], [0.46, 0.10, 0.22], 0.045), C.paint, TUMBLE);
}

function addMirrors(body: PartBin, trim: PartBin, d: Dims): void {
  const z = 0.84;
  const y = 1.05;
  const x = d.hw - 0.065;
  for (const side of SIDES) {
    addChamfer(body, C.paint, [side * x, y, z], [0.11, 0.08, 0.15], 0.03);
    addBox(trim, C.mirrorFace, [side * x, y, z - 0.078], [0.09, 0.058, 0.006]);
    addBox(body, C.paint, [side * (d.cabHW + 0.02), y - 0.015, z - 0.02], [0.10, 0.035, 0.08]);
  }
}

export function tumblehomeCarve(): Carve {
  return TUMBLE;
}

function cabinSlab(profile: readonly Pt[], d: Dims): THREE.BufferGeometry {
  const slab = roundedSlab(profile, 2 * d.cabHW, CABIN_BEVEL);
  const pos = slab.getAttribute('position');
  const nor = slab.getAttribute('normal');
  const lean = (d.cabHW * TUMBLEHOME) / ROOF_SPAN;
  const norm = Math.hypot(1, lean);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    if (Math.abs(x) < d.cabHW - 1e-6 || pos.getY(i) > BELT_Y) continue;
    // Equals the flank normal after tumblehomeCarve; the creased shell would blend it with the floor fan.
    nor.setXYZ(i, Math.sign(x) / norm, lean / norm, 0);
  }
  return slab;
}

export function addCabin(body: PartBin, trim: PartBin, glass: PartBin, d: Dims, crown: Carve, arches: readonly WheelArch[]): void {
  const profile = cabinProfile();
  body.add(cabinSlab(profile, d), C.paint, crown);
  addScreens(trim, glass, d);
  addSideGlass(trim, glass, d, profile);
  addSideDetails(trim, d);
  addLivery(trim, d, arches);
  addRoofSign(body, trim, profile);
  addMirrors(body, trim, d);
}
