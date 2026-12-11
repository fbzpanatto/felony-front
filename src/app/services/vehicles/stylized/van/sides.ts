import * as THREE from 'three';
import { Pt, SIDES, StylizedWheelSlot } from '../types';
import { archLayoutFor } from './arches';
import { PartBin, roundCorners, sideDisc } from '../kit';
import { Dims, layeringFor } from './constants';
import { C } from './materials';
import {
  CAB_GLASS_SPAN,
  CAB_PILLAR_W,
  CAB_SEAM_GAP,
  SEAM_W,
  SLIDER_GAP,
  SLIDER_SPAN,
  WINDOW_RUBBER,
} from './constants';
import { sidePanel, sideRibbon } from './draw';
import { flankEnd } from './surface';

const DOOR_GAP = 0.02;
const DOOR_ARCH_GAP = 0.12;
const DOOR_BOTTOM_LIFT = 0.06;
const DOOR_RADIUS = 0.06;
const DOOR_ARCH_STEPS = 14;
const DOOR_SEAM_LIFT = 0.002;
const HANDLE_PROUD = 0.02;

export interface CabLayout {
  glassBeltFrontZ: number;
  glassBeltRearZ: number;
  glassTopFrontZ: number;
  sliderFrontZ: number;
  sliderRearZ: number;
}

export function cabLayout(d: Dims): CabLayout {
  const glassBeltFrontZ = flankEnd(d, 1, d.belt) - CAB_PILLAR_W;
  const glassBeltRearZ = glassBeltFrontZ - CAB_GLASS_SPAN;
  return {
    glassBeltFrontZ,
    glassBeltRearZ,
    glassTopFrontZ: flankEnd(d, 1, d.winTop) - CAB_PILLAR_W,
    sliderFrontZ: glassBeltRearZ - CAB_SEAM_GAP - SLIDER_GAP,
    sliderRearZ: glassBeltRearZ - CAB_SEAM_GAP - SLIDER_GAP - SLIDER_SPAN,
  };
}

/** Front door shut line: follows the glass frame, drops ahead of the B pillar and runs over the front arch at a constant gap. */
export function frontDoorOutline(d: Dims, slots: readonly StylizedWheelSlot[], steerMax: number): Pt[] {
  const cab = cabLayout(d);
  const g = WINDOW_RUBBER + DOOR_GAP;
  const rearZ = cab.glassBeltRearZ - g;
  const top = d.winTop + g;
  const frontBelt = cab.glassBeltFrontZ + g;
  const bottom = d.bottom + DOOR_BOTTOM_LIFT;
  const arch = archLayoutFor(d, slots, steerMax).filter((a) => a.side === 1).sort((a, b) => b.z - a.z)[0];
  let lower: Pt[] = [[frontBelt, bottom]];
  if (arch && frontBelt > arch.z - arch.rx - DOOR_ARCH_GAP) {
    const rx = arch.rx + DOOR_ARCH_GAP;
    const ry = arch.ry + DOOR_ARCH_GAP;
    const from = Math.acos(THREE.MathUtils.clamp((frontBelt - arch.z) / rx, -1, 1));
    const to = Math.PI - Math.asin(THREE.MathUtils.clamp((bottom - arch.cy) / ry, -1, 1));
    lower = Array.from({ length: DOOR_ARCH_STEPS + 1 }, (_, i): Pt => {
      const a = from + ((to - from) * i) / DOOR_ARCH_STEPS;
      return [arch.z + rx * Math.cos(a), arch.cy + ry * Math.sin(a)];
    });
  }
  return roundCorners([[rearZ, top], [cab.glassTopFrontZ + g, top], [frontBelt, d.belt - g], ...lower, [rearZ, bottom]], DOOR_RADIUS, 3);
}

export function sliderOutline(d: Dims): Pt[] {
  const cab = cabLayout(d);
  const top = d.winTop + WINDOW_RUBBER + DOOR_GAP;
  const bottom = d.bottom + DOOR_BOTTOM_LIFT;
  return roundCorners([[cab.sliderRearZ, bottom], [cab.sliderFrontZ, bottom], [cab.sliderFrontZ, top], [cab.sliderRearZ, top]], DOOR_RADIUS, 3);
}

export function addSideDetails(trim: PartBin, d: Dims, slots: readonly StylizedWheelSlot[], steerMax: number): void {
  const cab = cabLayout(d);
  const door = frontDoorOutline(d, slots, steerMax);
  const slider = sliderOutline(d);
  const layer = layeringFor(d);

  for (const side of SIDES) {
    trim.add(sideRibbon(door, d.shellX + DOOR_SEAM_LIFT, side, SEAM_W), C.seam);
    trim.add(sideRibbon(slider, d.shellX + DOOR_SEAM_LIFT, side, SEAM_W), C.seam);
    for (const z of [cab.glassBeltRearZ + 0.12, cab.sliderFrontZ - 0.30]) {
      sidePanel(trim, C.handle, side, d.shellX + HANDLE_PROUD, HANDLE_PROUD + 0.004, z, z + 0.20, d.belt - 0.15, d.belt - 0.07);
      sidePanel(trim, C.handleBar, side, d.shellX + HANDLE_PROUD + 0.006, 0.010, z + 0.03, z + 0.17, d.belt - 0.125, d.belt - 0.095);
    }
  }

  addSteps(trim, d);
  addFuelDoor(trim, d, layer.doorLeafOuterX);
  addExhaust(trim, d);
}

function addSteps(trim: PartBin, d: Dims): void {
  const cab = cabLayout(d);
  const spans: [number, number][] = [
    [cab.sliderRearZ + 0.12, cab.sliderFrontZ - 0.10],
  ];
  for (const side of SIDES) {
    for (const [z0, z1] of spans) {
      sidePanel(trim, C.step, side, d.l1 + 0.055, 0.075, z0, z1, d.bottom - 0.09, d.bottom - 0.025);
      sidePanel(trim, C.bumperLip, side, d.l1 + 0.052, 0.070, z0 + 0.03, z1 - 0.03, d.bottom - 0.075, d.bottom - 0.045);
    }
  }
}

function addFuelDoor(trim: PartBin, d: Dims, leafX: number): void {
  const z = -d.half + 1.30;
  const y = d.bottom + 0.92;
  sidePanel(trim, C.frame, -1, leafX, 0.016, z - 0.20, z + 0.20, y - 0.17, y + 0.17);
  sidePanel(trim, C.skirtStrip, -1, leafX + 0.008, 0.012, z - 0.16, z + 0.16, y - 0.13, y + 0.13);
}

function addExhaust(trim: PartBin, d: Dims): void {
  const z = d.rearSurf + 0.22;
  const y = d.bottom - 0.05;
  const x = -d.shellX + 0.42;
  trim.add(new THREE.CylinderGeometry(0.048, 0.048, 0.30, 12, 1, true).rotateX(Math.PI / 2).translate(x, y, z), C.exhaust);
  trim.add(sideDisc(0.048, 12, -1, x - 0.02, y, z + 0.05), C.pipeMouth);
  trim.add(new THREE.TorusGeometry(0.048, 0.008, 4, 12).translate(x, y, z + 0.15), C.chrome);
}
