import { Pt, StylizedWheelSlot } from '../types';
import { PartBin, bezierArchProfiles, extrudeProfile, sideShape } from '../kit';
import { C } from '../passenger/materials';
import {
  ARCH_DIVISIONS, ARCH_HOLE_INSET, ARCH_LIP_BOTTOM, ARCH_LIP_CROWN, ARCH_RX, ARCH_RY, BOTTOM,
  LINER_INSET, LINER_THICK, LINER_WALL_GAP, WELL_CLEARANCE, WHEEL_HALF_FACTOR, WHEEL_TUCK,
} from './constants';
import { halfWidth } from './surface';

export interface Arch {
  side: 1 | -1;
  z: number;
  cy: number;
  innerWallX: number;
  outline: Pt[];
}

function wheelExtent(slot: StylizedWheelSlot, steerMax: number): { zExtent: number; xInner: number } {
  const steer = slot.front ? steerMax : 0;
  const half = slot.w * WHEEL_HALF_FACTOR;
  return { zExtent: slot.r * Math.cos(steer) + half * Math.sin(steer), xInner: half * Math.cos(steer) + slot.r * Math.sin(steer) };
}

function archRx(slot: StylizedWheelSlot, steerMax: number): number {
  return Math.max(ARCH_RX * slot.r, wheelExtent(slot, steerMax).zExtent + WELL_CLEARANCE + LINER_INSET + LINER_THICK);
}

function archRy(slot: StylizedWheelSlot): number {
  return Math.max(ARCH_RY * slot.r, slot.r + WELL_CLEARANCE + LINER_INSET + LINER_THICK + 0.01);
}

function outlineFor(slot: StylizedWheelSlot, inset: number, steerMax: number): Pt[] {
  return bezierArchProfiles({
    z: slot.z, cy: slot.y, rx: archRx(slot, steerMax) - inset, ry: archRy(slot) - inset, lipCrown: ARCH_LIP_CROWN,
    lipBottom: ARCH_LIP_BOTTOM, bottomY: BOTTOM, holeInset: ARCH_HOLE_INSET, divisions: ARCH_DIVISIONS,
  }).hole;
}

export function archLayoutFor(slots: readonly StylizedWheelSlot[], steerMax: number): Arch[] {
  const wall = (side: number): number => Math.min(...slots
    .filter((s) => (s.x < 0 ? -1 : 1) === side)
    .map((s) => Math.abs(s.x) - WHEEL_TUCK - wheelExtent(s, steerMax).xInner - WELL_CLEARANCE - LINER_WALL_GAP));
  return slots.map((slot): Arch => {
    const side = slot.x < 0 ? -1 : 1;
    return { side, z: slot.z, cy: slot.y, innerWallX: wall(side), outline: outlineFor(slot, 0, steerMax) };
  });
}

/** Dark liner ring inside each arch and the inner well wall, so no paint or background shows in the well. */
export function addArchLiners(trim: PartBin, slots: readonly StylizedWheelSlot[], steerMax: number): void {
  for (const arch of archLayoutFor(slots, steerMax)) {
    const slot = slots.find((s) => s.z === arch.z && (s.x < 0 ? -1 : 1) === arch.side)!;
    const wallX = arch.innerWallX + LINER_WALL_GAP;
    const inner = outlineFor(slot, LINER_INSET, steerMax);
    const outer = outlineFor(slot, LINER_INSET + LINER_THICK, steerMax);
    const depth = halfWidth(arch.cy) - wallX;
    trim.add(extrudeProfile([...inner, ...outer.reverse()], depth, 0).translate(arch.side * (wallX + depth / 2), 0, 0), C.arch);
    trim.add(sideShape(inner, arch.side * wallX, arch.side), C.arch);
  }
}
