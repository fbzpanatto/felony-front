import * as THREE from 'three';
import { PartBin, addBox, addChamfer, extrudeProfile, quad } from '../kit';
import { SIDES } from '../types';
import { Dims, underbodyBottomFor } from './dims';
import { C } from './materials';
import { layeringFor, truckLiverySegmentsFor } from './livery';
import { onBoxRear, sidePanel } from './draw';

const REAR_FRAME_PROUD = 0.04;
const REAR_TAPE_SEGMENTS = 10;
import {
  BOX_BEVEL,
  BOX_CAP_H,
  BOX_POST_W,
  BOX_RAIL_H,
  BOX_SKIRT_H,
  PLATE_H,
  PLATE_W,
  REAR_BUMPER_DEPTH,
  REAR_BUMPER_H,
  REAR_BUMPER_INSET,
  REAR_BUMPER_PROUD,
  REAR_DOOR_BOTTOM,
  REAR_DOOR_GAP,
  REAR_DOOR_PROUD,
  REAR_DOOR_RIB,
  REAR_DOOR_RIBS,
  REAR_DOOR_SIDE,
  REAR_DOOR_TOP,
  REAR_OUTER_ROD_INSET,
  REAR_PLATE_LIFT,
  REAR_ROD_RADIUS,
  REAR_ROD_X,
  REAR_BUMPER_Y,
  REAR_SILL_DEPTH,
  REAR_SILL_H,
  REAR_STRUT_DEPTH,
  REAR_STRUT_W,
  REAR_STRUT_X,
  TAIL_HOUSING_DEPTH,
  TAIL_HOUSING_H,
  TAIL_HOUSING_MID,
  TAIL_HOUSING_W,
  TAIL_LIGHT_INSET,
  TAIL_LIGHT_LIFT,
} from './constants';

export function addBoxBody(body: PartBin, d: Dims): void {
  body.add(extrudeProfile([
    [d.boxRear, d.boxFloor],
    [d.boxFront, d.boxFloor],
    [d.boxFront, d.boxRoof],
    [d.boxRear, d.boxRoof],
  ], 2 * d.shellX, BOX_BEVEL, 3, 40), C.paint);
}

export function addBoxSideTrim(trim: PartBin, d: Dims): void {
  const layer = layeringFor(d);
  const layout = truckLiverySegmentsFor(d);
  const railX = layer.boxRailOuterX;
  for (const side of SIDES) {
    sidePanel(trim, C.skirt, side, railX, 0.03, d.boxRear + 0.02, d.boxFront - 0.02, d.boxFloor, d.boxFloor + BOX_SKIRT_H);
    sidePanel(trim, C.slat, side, railX + 0.002, 0.022, d.boxRear + 0.02, d.boxFront - 0.02, d.boxFloor + BOX_SKIRT_H, d.boxFloor + BOX_SKIRT_H + 0.035);
    sidePanel(trim, C.roofRail, side, railX, 0.03, layout.zLo - BOX_POST_W, layout.zLo, layout.y0, layout.y1);
    sidePanel(trim, C.roofRail, side, railX, 0.03, layout.zHi, layout.zHi + BOX_POST_W, layout.y0, layout.y1);
    sidePanel(trim, C.roofRail, side, railX, 0.03, layout.zLo - 0.02, layout.zHi + 0.02, layout.y1 - 0.02, layout.y1 + BOX_RAIL_H - 0.02);
    sidePanel(trim, C.roofRail, side, railX, 0.03, layout.zLo - 0.02, layout.zHi + 0.02, layout.y0 - 0.02, layout.y0 + BOX_RAIL_H - 0.02);
    sidePanel(trim, C.roofRail, side, railX, 0.035, d.boxRear + 0.02, d.boxFront - 0.02, d.boxRoof - BOX_CAP_H, d.boxRoof - 0.02);
    const markerY = d.boxFloor + BOX_SKIRT_H / 2;
    const markers: [number, number][] = [
      [d.boxFront - 0.35, C.amber],
      [d.boxFront - 1.65, C.amber],
      [d.boxRear + 1.20, C.amber],
      [d.boxRear + 0.30, C.tailRed],
    ];
    for (const [z, color] of markers) {
      sidePanel(trim, C.frame, side, railX + 0.005, 0.018, z - 0.06, z + 0.06, markerY - 0.036, markerY + 0.036);
      sidePanel(trim, color, side, railX + 0.009, 0.018, z - 0.045, z + 0.045, markerY - 0.024, markerY + 0.024);
    }
  }
}

export function addBoxRoofBows(body: PartBin, trim: PartBin, d: Dims): void {
  const z0 = d.boxRear + 0.08;
  const z1 = d.boxFront - 0.08;
  const count = 9;
  for (let i = 0; i < count; i++) {
    const z = z0 + ((z1 - z0) * i) / (count - 1);
    addBox(body, C.paint, [0, d.boxRoof + 0.001, z], [2 * (d.shellX - 0.05), 0.008, 0.038]);
  }
  for (const side of SIDES) {
    addBox(trim, C.roofRail, [side * (d.shellX - 0.03), d.boxRoof + 0.002, (d.boxRear + d.boxFront) / 2], [0.05, 0.010, d.boxFront - d.boxRear - 0.06]);
  }
}

export function addRearDoors(trim: PartBin, d: Dims): void {
  const y0 = d.boxFloor + REAR_DOOR_BOTTOM;
  const y1 = d.boxRoof - REAR_DOOR_TOP;
  const outer = d.hw - REAR_DOOR_SIDE;
  const leafZ = d.boxRear - REAR_DOOR_GAP - REAR_DOOR_PROUD / 2;
  for (const side of SIDES) {
    const x0 = side > 0 ? 0.02 : -outer;
    const x1 = side > 0 ? outer : -0.02;
    addBox(trim, C.doorLeaf, [(x0 + x1) / 2, (y0 + y1) / 2, leafZ], [x1 - x0, y1 - y0, REAR_DOOR_PROUD]);
    for (let i = 1; i <= REAR_DOOR_RIBS; i++) {
      const y = y0 + ((y1 - y0) * i) / (REAR_DOOR_RIBS + 1);
      addBox(trim, C.doorFrame, [(x0 + x1) / 2, y, leafZ - REAR_DOOR_PROUD / 2 - 0.01], [x1 - x0 - 0.04, REAR_DOOR_RIB, 0.02]);
    }
    for (const x of [side * REAR_ROD_X, side * (d.hw - REAR_OUTER_ROD_INSET)]) {
      trim.add(new THREE.CylinderGeometry(REAR_ROD_RADIUS, REAR_ROD_RADIUS, y1 - y0 - 0.10, 6, 1, false).translate(x, (y0 + y1) / 2, leafZ - REAR_DOOR_PROUD / 2 - 0.025), C.rod);
      addBox(trim, C.handle, [x, y0 + (y1 - y0) * 0.52, leafZ - REAR_DOOR_PROUD / 2 - 0.025], [0.05, 0.05, 0.04]);
    }
    const postInner = outer + 0.01;
    const postOuter = d.shellX + 0.012;
    const postBottom = tailLampAnchor(d).base + TAIL_HOUSING_MID + TAIL_HOUSING_H / 2 + 0.01;
    const postX = side * (postInner + postOuter) / 2;
    addChamfer(trim, C.rearFrame, [postX, (postBottom + d.boxRoof) / 2, d.boxRear - REAR_FRAME_PROUD / 2 + 0.005], [postOuter - postInner, d.boxRoof - postBottom, REAR_FRAME_PROUD + 0.01], 0.008);
    const hingeLow = postBottom + 0.12;
    for (const y of [hingeLow, (hingeLow + y1 - 0.20) / 2, y1 - 0.20]) {
      addChamfer(trim, C.hinge, [postX, y, d.boxRear - REAR_FRAME_PROUD - 0.012], [0.12, 0.07, 0.03], 0.008);
      addBox(trim, C.hinge, [side * (outer - 0.06), y, leafZ - REAR_DOOR_PROUD / 2 - 0.008], [0.14, 0.04, 0.02]);
    }
  }
  addBox(trim, C.seal, [0, (y0 + y1) / 2, leafZ - REAR_DOOR_PROUD / 2 - 0.005], [0.02, y1 - y0, 0.02]);
  addChamfer(trim, C.rearFrame, [0, y1 + (d.boxRoof - y1) / 2, d.boxRear - REAR_FRAME_PROUD / 2 + 0.005], [2 * (d.shellX + 0.012), d.boxRoof - y1, REAR_FRAME_PROUD + 0.01], 0.008);
  onBoxRear(trim, C.plateBack, d, 0.50, d.boxFloor + REAR_PLATE_LIFT, PLATE_W, PLATE_H + 0.02, 0.04);
  onBoxRear(trim, C.plate, d, 0.50, d.boxFloor + REAR_PLATE_LIFT, PLATE_W - 0.04, PLATE_H - 0.02, 0.046);
  addBox(trim, C.frame, [0.50, d.boxFloor + REAR_PLATE_LIFT + PLATE_H * 0.5 + 0.10, d.boxRear - 0.022], [0.16, 0.03, 0.03]);
  addBox(trim, C.lens, [0.50, d.boxFloor + REAR_PLATE_LIFT + PLATE_H * 0.5 + 0.10, d.boxRear - 0.038], [0.11, 0.014, 0.004]);
}

export function tailLampAnchor(d: Dims): { x: number; base: number } {
  return { x: d.hw - TAIL_LIGHT_INSET, base: d.boxFloor + TAIL_LIGHT_LIFT };
}

export interface TailLens {
  y: number;
  h: number;
}

const TAIL_LENS_W = 0.16;
const TAIL_LENS_FACE = 0.06;
const TAIL_LENS_DEPTH = 0.016;
const TAIL_OVERLAY_LIFT = 0.001;
export const TAIL_AMBER: readonly TailLens[] = [0.454, 0.49, 0.526].map((y) => ({ y, h: 0.028 }));
export const TAIL_RED: readonly TailLens[] = [{ y: 0.19, h: 0.14 }, { y: 0.35, h: 0.14 }];
export const TAIL_REVERSE: readonly TailLens[] = [{ y: 0.05, h: 0.10 }];

export function tailLensQuads(d: Dims, lenses: readonly TailLens[], side: number): THREE.BufferGeometry[] {
  const { x, base } = tailLampAnchor(d);
  return lenses.map((lens) => quad(TAIL_LENS_W, lens.h, side * x, base + lens.y, d.boxRear - TAIL_LENS_FACE - TAIL_OVERLAY_LIFT, -1));
}

export function addRearLights(trim: PartBin, d: Dims): void {
  const { x, base } = tailLampAnchor(d);
  const housingFront = d.boxRear - TAIL_HOUSING_DEPTH;
  for (const side of SIDES) {
    addChamfer(trim, C.bumper, [side * x, base + TAIL_HOUSING_MID, d.boxRear - (TAIL_HOUSING_DEPTH - 0.01) / 2], [TAIL_HOUSING_W, TAIL_HOUSING_H, TAIL_HOUSING_DEPTH + 0.01], 0.012);
    addBox(trim, C.frame, [side * x, base + TAIL_HOUSING_MID, housingFront - 0.002], [TAIL_HOUSING_W - 0.03, TAIL_HOUSING_H - 0.04, 0.006]);
    const lenses: [readonly TailLens[], number][] = [[TAIL_AMBER, C.amber], [TAIL_RED, C.tailRed], [TAIL_REVERSE, C.lens]];
    for (const [set, color] of lenses) {
      for (const lens of set) {
        addChamfer(trim, color, [side * x, base + lens.y, d.boxRear - TAIL_LENS_FACE + TAIL_LENS_DEPTH / 2], [TAIL_LENS_W, lens.h, TAIL_LENS_DEPTH], 0.004);
      }
    }
  }
  addRearBumper(trim, d);
}

function addRearBumper(trim: PartBin, d: Dims): void {
  const top = underbodyBottomFor(d) + 0.02;
  addChamfer(trim, C.bumper, [0, REAR_BUMPER_Y, d.boxRear - REAR_BUMPER_PROUD], [2 * (d.hw - REAR_BUMPER_INSET), REAR_BUMPER_H, REAR_BUMPER_DEPTH], 0.03);
  const barW = 2 * (d.hw - REAR_BUMPER_INSET) - 0.08;
  const tapeZ = d.boxRear - REAR_BUMPER_PROUD - REAR_BUMPER_DEPTH / 2 - 0.002;
  for (let i = 0; i < REAR_TAPE_SEGMENTS; i++) {
    const x = -barW / 2 + (i + 0.5) * barW / REAR_TAPE_SEGMENTS;
    addBox(trim, i % 2 === 0 ? C.tailRed : C.tape, [x, REAR_BUMPER_Y, tapeZ], [barW / REAR_TAPE_SEGMENTS - 0.004, 0.07, 0.004]);
  }
  const bottom = REAR_BUMPER_Y + REAR_BUMPER_H / 2 - 0.02;
  for (const side of SIDES) {
    addBox(trim, C.chassis, [side * REAR_STRUT_X, (top + bottom) / 2, d.boxRear + 0.02], [REAR_STRUT_W, top - bottom, REAR_STRUT_DEPTH]);
  }
  addBox(trim, C.skirt, [0, d.boxFloor - REAR_SILL_H / 2 + 0.02, d.boxRear - REAR_SILL_DEPTH / 2 + 0.02], [2 * (d.shellX - 0.02), REAR_SILL_H, REAR_SILL_DEPTH]);
}

export function addBoxFrontMarkers(trim: PartBin, d: Dims): void {
  for (const x of [-0.50, 0, 0.50]) {
    addBox(trim, C.amber, [x, d.boxRoof - 0.10, d.boxFront + 0.02], [0.10, 0.05, 0.04]);
  }
}
