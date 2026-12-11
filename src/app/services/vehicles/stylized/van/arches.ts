import { Pt, SIDES, StylizedWheelSlot } from '../types';
import { PartBin, bezierArchProfiles, extrudeProfile, sideShape } from '../kit';
import { Dims } from './constants';
import { C } from './materials';
import { layeringFor } from './constants';
import {
  ARCH_DIVISIONS,
  ARCH_HOLE_INSET,
  ARCH_LIP_BOTTOM,
  ARCH_LIP_CROWN,
  ARCH_RIM_BEVEL,
  ARCH_RIM_WIDTH,
  ARCH_RX,
  ARCH_RY,
  LINER_INSET,
  LINER_THICK,
  LINER_WALL_GAP,
  WELL_CLEARANCE,
  WHEEL_HALF_FACTOR,
  WHEEL_TUCK,
} from './constants';

export interface WheelExtent {
  zExtent: number;
  xInner: number;
}

export function wheelExtent(slot: StylizedWheelSlot, steerMax: number): WheelExtent {
  const steer = slot.front ? steerMax : 0;
  const half = slot.w * WHEEL_HALF_FACTOR;
  return {
    zExtent: slot.r * Math.cos(steer) + half * Math.sin(steer),
    xInner: half * Math.cos(steer) + slot.r * Math.sin(steer),
  };
}

export function archRx(slot: StylizedWheelSlot, steerMax: number): number {
  return Math.max(ARCH_RX * slot.r, wheelExtent(slot, steerMax).zExtent + WELL_CLEARANCE + LINER_INSET + LINER_THICK);
}

export function archRy(slot: StylizedWheelSlot): number {
  return Math.max(ARCH_RY * slot.r, slot.r + WELL_CLEARANCE + LINER_INSET + LINER_THICK + 0.01);
}

export function wheelCenterX(slot: StylizedWheelSlot): number {
  return Math.abs(slot.x) - WHEEL_TUCK;
}

export function innerWallFor(side: number, slots: readonly StylizedWheelSlot[], steerMax: number): number {
  const walls = slots
    .filter((slot) => (slot.x < 0 ? -1 : 1) === side)
    .map((slot) => wheelCenterX(slot) - wheelExtent(slot, steerMax).xInner - WELL_CLEARANCE - LINER_WALL_GAP);
  return Math.min(...walls);
}

export function archOutlineFor(d: Dims, slot: StylizedWheelSlot, inset: number, steerMax: number): Pt[] {
  const { hole } = bezierArchProfiles({
    z: slot.z,
    cy: slot.y,
    rx: archRx(slot, steerMax) - inset,
    ry: archRy(slot) - inset,
    lipCrown: ARCH_LIP_CROWN,
    lipBottom: ARCH_LIP_BOTTOM,
    bottomY: d.bottom,
    holeInset: ARCH_HOLE_INSET,
    divisions: ARCH_DIVISIONS,
  });
  return hole;
}

export interface VanArchLayout {
  side: 1 | -1;
  z: number;
  cy: number;
  rx: number;
  ry: number;
  holeOuterX: number;
  rimOuterX: number;
  innerWallX: number;
  openX: number;
  crownY: number;
  outline: Pt[];
}

export function archLayoutFor(d: Dims, slots: readonly StylizedWheelSlot[], steerMax: number): VanArchLayout[] {
  const layer = layeringFor(d);
  return slots.map((slot): VanArchLayout => {
    const side = slot.x < 0 ? -1 : 1;
    return {
      side,
      z: slot.z,
      cy: slot.y,
      rx: archRx(slot, steerMax),
      ry: archRy(slot),
      holeOuterX: layer.archHoleOuterX,
      rimOuterX: layer.archRimOuterX,
      innerWallX: innerWallFor(side, slots, steerMax),
      openX: d.shellX,
      crownY: slot.y + archRy(slot),
      outline: archOutlineFor(d, slot, 0, steerMax),
    };
  });
}

export function addArches(body: PartBin, trim: PartBin, d: Dims, slots: readonly StylizedWheelSlot[], steerMax: number): void {
  for (const slot of slots) {
    const side = slot.x < 0 ? -1 : 1;
    const layout = archLayoutFor(d, slots, steerMax).find((arch) => arch.side === side && arch.z === slot.z);
    if (!layout) continue;
    const { rim } = bezierArchProfiles({
      z: layout.z,
      cy: layout.cy,
      rx: layout.rx,
      ry: layout.ry,
      lipCrown: ARCH_LIP_CROWN,
      lipBottom: ARCH_LIP_BOTTOM,
      bottomY: d.bottom,
      holeInset: ARCH_HOLE_INSET,
      divisions: ARCH_DIVISIONS,
    });
    body.add(extrudeProfile(rim, ARCH_RIM_WIDTH, ARCH_RIM_BEVEL).translate(side * (layout.rimOuterX - ARCH_RIM_WIDTH / 2), 0, 0), C.paint);

    const wallX = layout.innerWallX + LINER_WALL_GAP;
    const inner = archOutlineFor(d, slot, LINER_INSET, steerMax);
    const outer = archOutlineFor(d, slot, LINER_INSET + LINER_THICK, steerMax);
    const depth = layout.openX - wallX;
    trim.add(extrudeProfile([...inner, ...outer.reverse()], depth, 0).translate(side * (wallX + depth / 2), 0, 0), C.arch);
    trim.add(sideShape(inner, side * wallX, side), C.arch);
  }
  void SIDES;
}
