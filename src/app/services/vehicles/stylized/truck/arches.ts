import { CONFIG } from '../../../../models/constants';
import { Pt, StylizedRigSpec, StylizedWheelSlot } from '../types';
import { PartBin, archOutline, bezierArchProfiles, extrudeProfile, sideShape } from '../kit';
import { Dims, dimsFor } from './dims';
import { layeringFor } from './livery';
import { C } from './materials';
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

interface WheelExtent {
  zExtent: number;
  xInner: number;
}

function wheelExtent(slot: StylizedWheelSlot): WheelExtent {
  const steer = slot.front ? CONFIG.VEHICLES.truck.steerMax : 0;
  const half = slot.w * WHEEL_HALF_FACTOR;
  return {
    zExtent: slot.r * Math.cos(steer) + half * Math.sin(steer),
    xInner: half * Math.cos(steer) + slot.r * Math.sin(steer),
  };
}

export function archRx(slot: StylizedWheelSlot): number {
  return Math.max(ARCH_RX * slot.r, wheelExtent(slot).zExtent + WELL_CLEARANCE + LINER_INSET + LINER_THICK);
}

function archRy(slot: StylizedWheelSlot): number {
  return Math.max(ARCH_RY * slot.r, slot.r + WELL_CLEARANCE + LINER_INSET + LINER_THICK + 0.01);
}

export function wheelCenterX(slot: StylizedWheelSlot): number {
  return Math.abs(slot.x) - WHEEL_TUCK;
}

function frontSlots(slots: readonly StylizedWheelSlot[]): StylizedWheelSlot[] {
  return slots.filter((slot) => slot.front);
}

export function innerWallFor(side: number, slots: readonly StylizedWheelSlot[], d: Dims): number {
  const walls = frontSlots(slots)
    .filter((slot) => (slot.x < 0 ? -1 : 1) === side)
    .map((slot) => wheelCenterX(slot) - wheelExtent(slot).xInner - WELL_CLEARANCE - LINER_WALL_GAP);
  return walls.length > 0 ? Math.min(...walls) : d.cabShellX * 0.5;
}

function archOutlineFor(d: Dims, slot: StylizedWheelSlot, inset: number): Pt[] {
  return archOutline(slot.z, slot.y, archRx(slot) - inset, archRy(slot) - inset, ARCH_HOLE_INSET, d.cabBottom, ARCH_DIVISIONS);
}

export interface TruckArchLayout {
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

export function archLayoutFor(d: Dims, slots: readonly StylizedWheelSlot[]): TruckArchLayout[] {
  const layer = layeringFor(d);
  return frontSlots(slots).map((slot): TruckArchLayout => {
    const side = slot.x < 0 ? -1 : 1;
    return {
      side,
      z: slot.z,
      cy: slot.y,
      rx: archRx(slot),
      ry: archRy(slot),
      holeOuterX: layer.archHoleOuterX,
      rimOuterX: layer.archRimOuterX,
      innerWallX: innerWallFor(side, slots, d),
      openX: d.cabShellX,
      crownY: slot.y + archRy(slot),
      outline: archOutlineFor(d, slot, 0),
    };
  });
}

export function truckArchLayout(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): TruckArchLayout[] {
  return archLayoutFor(dimsFor(spec), slots);
}

export function truckWheelClearance(): number {
  return WELL_CLEARANCE;
}

export function truckWheelHalfWidth(slot: StylizedWheelSlot): number {
  return slot.w * WHEEL_HALF_FACTOR;
}

export function truckWheelTuck(): number {
  return WHEEL_TUCK;
}

export function addArches(body: PartBin, trim: PartBin, d: Dims, slots: readonly StylizedWheelSlot[]): void {
  const fronts = frontSlots(slots);
  const layouts = archLayoutFor(d, slots);
  layouts.forEach((arch, i) => {
    const slot = fronts[i];
    const { rim } = bezierArchProfiles({
      z: arch.z,
      cy: arch.cy,
      rx: arch.rx,
      ry: arch.ry,
      lipCrown: ARCH_LIP_CROWN,
      lipBottom: ARCH_LIP_BOTTOM,
      bottomY: d.cabBottom,
      holeInset: ARCH_HOLE_INSET,
      divisions: ARCH_DIVISIONS,
    });
    body.add(extrudeProfile(rim, ARCH_RIM_WIDTH, ARCH_RIM_BEVEL).translate(arch.side * (arch.rimOuterX - ARCH_RIM_WIDTH / 2), 0, 0), C.paint);

    const wallX = arch.innerWallX + LINER_WALL_GAP;
    const ring = [...archOutlineFor(d, slot, LINER_INSET), ...archOutlineFor(d, slot, LINER_INSET + LINER_THICK).reverse()];
    const depth = arch.openX - wallX;
    trim.add(extrudeProfile(ring, depth, 0).translate(arch.side * (wallX + depth / 2), 0, 0), C.arch);
    trim.add(sideShape(archOutlineFor(d, slot, LINER_INSET), arch.side * wallX, arch.side), C.arch);
  });
}
