import * as THREE from 'three';
import { Pt, SIDES, Vec3 } from '../types';
import { Carve, PartBin, addBox, addChamfer, cubicSamples, profileTopAt, quadSamples, roundCorners } from '../kit';
import { C, GLASS_TINT } from '../passenger/materials';
import { roundedSlab } from '../passenger/shell';
import { rakedPlane, sidePanel, sidePolygon } from '../passenger/draw';
import { sideMap } from '../passenger/groove';
import { addRing } from '../passenger/patch';
import { addCurvedPane, addPillar, addSideWindow, crownedRows } from '../passenger/glass';
import { tumblehomeCarve as kitTumblehome } from '../passenger/carves';
import { BELT_Y, CABIN_BEVEL, CABIN_REAR_Z, Dims, ROOF_FRONT_Z, ROOF_PEAK_Z, ROOF_REAR_Z } from './dims';

const FLOOR_Y = 0.90;
const TUMBLEHOME = 0.135;
const WS_BASE: Pt = [1.00, 0.98];
const WS_TOP: Pt = [ROOF_FRONT_Z, 1.39];
const BL_TOP: Pt = [ROOF_REAR_Z, 1.39];
const BL_BASE: Pt = [CABIN_REAR_Z, 0.99];
const ROOF_Y = 1.42;
const ROOF_SPAN = ROOF_Y - BELT_Y;
const SILL_Y = 1.025;
const WINDOW_TOP_DROP = 0.08;
const A_PILLAR_GAP = 0.12;
const C_PILLAR_GAP = 0.27;
const B_PILLAR_Z = -0.22;
const B_PILLAR_WIDTH = 0.085;
const WINDOW_RADIUS = 0.05;
const WINDOW_RUBBER = 0.012;
const WINDOW_LAYER_GAP = 0.016;
const PANE_OFF = 0.008;
const PANE_CROWN = 0.02;
const FRAME_OFF = 0.004;
const HANDLE_POCKET_LIFT = 0.002;

function towards(from: Pt, to: Pt, dist: number): Pt {
  const len = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  return [from[0] + ((to[0] - from[0]) * dist) / len, from[1] + ((to[1] - from[1]) * dist) / len];
}

function lineZ(a: Pt, b: Pt, y: number): number {
  return a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
}

export function cabinProfile(): Pt[] {
  const p1 = towards(WS_TOP, WS_BASE, 0.14);
  const q1: Pt = [0.22, 1.40];
  const q2: Pt = [-0.76, 1.40];
  const p2 = towards(BL_TOP, BL_BASE, 0.16);
  const peak: Pt = [ROOF_PEAK_Z, ROOF_Y];
  return [
    [lineZ(WS_BASE, WS_TOP, FLOOR_Y), FLOOR_Y],
    p1,
    ...quadSamples(p1, WS_TOP, q1, 4),
    ...cubicSamples(q1, [0.05, 1.418], [-0.12, ROOF_Y], peak, 6),
    ...cubicSamples(peak, [-0.55, ROOF_Y], [-0.64, 1.412], q2, 6),
    ...quadSamples(q2, BL_TOP, p2, 4),
    BL_BASE,
    [CABIN_REAR_Z, FLOOR_Y],
  ];
}

function windowOutlines(profile: readonly Pt[]): Pt[][] {
  const top = (z: number): Pt => [z, profileTopAt(profile, z) - WINDOW_TOP_DROP];
  const frontZ = (y: number): number => lineZ(WS_BASE, WS_TOP, y) - A_PILLAR_GAP;
  const rearZ = (y: number): number => lineZ(BL_BASE, BL_TOP, y) + C_PILLAR_GAP;
  const half = B_PILLAR_WIDTH / 2;
  return [
    [[frontZ(SILL_Y), SILL_Y], top(0.30), top(0.0), top(B_PILLAR_Z + half + 0.2), top(B_PILLAR_Z + half), [B_PILLAR_Z + half, SILL_Y]],
    [[B_PILLAR_Z - half, SILL_Y], top(B_PILLAR_Z - half), top(-0.65), top(-0.95), [rearZ(SILL_Y), SILL_Y]],
  ];
}

function addScreens(trim: PartBin, glass: PartBin, d: Dims): void {
  const half = d.cabHW - CABIN_BEVEL - 0.05;
  const wsFrom = towards(WS_BASE, WS_TOP, 0.03);
  const wsTo = towards(towards(WS_TOP, WS_BASE, 0.14), WS_BASE, 0.02);
  const blTop = towards(BL_TOP, BL_BASE, 0.16);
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
  const handleX = d.shellX + WINDOW_LAYER_GAP;
  const pocket = roundCorners([[-0.20, 0.845], [0.02, 0.845], [0.02, 0.92], [-0.20, 0.92]], 0.03, 3);
  for (const side of SIDES) {
    const map = sideMap(side, d.shellX);
    const extractor: Pt[] = [[0.83,0.89],[0.96,0.89],[0.87,0.76],[0.82,0.65]];
    sidePolygon(trim,side,d.shellX+0.004,extractor,C.grille);
    addRing(trim,map,extractor,{lift:0.004,rise:0.012,width:0.006,color:C.skirtStrip,wallColor:C.arch});
    sidePolygon(trim, side, d.shellX + HANDLE_POCKET_LIFT, pocket, C.arch);
    addRing(trim, map, pocket, { lift: HANDLE_POCKET_LIFT, rise: 0.006, width: 0.008, color: C.skirtStrip, wallColor: C.arch });
    sidePanel(trim, C.handle, side, handleX, 0.02, -0.09 - 0.10, -0.09 + 0.10, 0.865, 0.90);
    sidePanel(trim, C.handleBar, side, handleX + 0.004, 0.012, -0.09 - 0.08, -0.09 + 0.08, 0.875, 0.89);
  }
}

function addMirrors(body: PartBin, trim: PartBin, d: Dims): void {
  const z = 0.85;
  const y = 1.06;
  const x = d.hw - 0.065;
  for (const side of SIDES) {
    addChamfer(body, C.paint, [side * x, y, z], [0.11, 0.085, 0.17], 0.03);
    addBox(trim, C.mirrorFace, [side * x, y, z - 0.088], [0.09, 0.062, 0.006]);
    addBox(body, C.paint, [side * (d.cabHW + 0.02), y - 0.015, z - 0.02], [0.10, 0.035, 0.08]);
  }
}

export function tumblehomeCarve(): Carve {
  return kitTumblehome({ beltY: BELT_Y, roofSpan: ROOF_SPAN, inward: TUMBLEHOME });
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

export function addCabin(body: PartBin, trim: PartBin, glass: PartBin, d: Dims, crown: Carve): void {
  const profile = cabinProfile();
  body.add(cabinSlab(profile, d), C.paint, crown);
  addScreens(trim, glass, d);
  addSideGlass(trim, glass, d, profile);
  addSideDetails(trim, d);
  addMirrors(body, trim, d);
  for (const side of SIDES) {
    const pocket = roundCorners([[-1.10, 0.87], [-0.88, 0.87], [-0.88, 0.93], [-1.10, 0.93]], 0.022, 4);
    sidePolygon(trim, side, d.shellX + 0.004, pocket, C.arch);
    addRing(trim, sideMap(side, d.shellX), pocket, { lift: 0.004, rise: 0.006, width: 0.007, color: C.skirtStrip, wallColor: C.arch });
    sidePanel(trim, C.handle, side, d.shellX + 0.018, 0.02, -1.08, -0.90, 0.892, 0.916);
  }
  for (const x of [-0.32, 0.30]) {
    addBox(trim, C.rubber, [x, 1.035, 0.965], [0.42, 0.012, 0.022]);
  }
}
