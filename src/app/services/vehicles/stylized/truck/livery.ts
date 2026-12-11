import { Pt, StylizedRigSpec, StylizedWheelSlot } from '../types';
import { Dims, dimsFor } from './dims';
import {
  BOX_LIVERY_BOTTOM,
  BOX_LIVERY_EDGE,
  BOX_LIVERY_FRONT,
  BOX_LIVERY_TOP,
  DOOR_FRAME_STEP,
  DOOR_LEAF_STEP,
  RIM_STEP,
  TRUCK_COVER_GAP,
  TRUCK_LIVERY_ASPECT,
  TRUCK_LIVERY_OFFSET,
} from './constants';

export interface TruckLayering {
  liveryX: number;
  archHoleOuterX: number;
  archRimOuterX: number;
  doorFrameOuterX: number;
  doorLeafOuterX: number;
  boxLiveryX: number;
  boxRailOuterX: number;
}

export function layeringFor(d: Dims): TruckLayering {
  const liveryX = d.cabShellX + TRUCK_LIVERY_OFFSET;
  const cover = liveryX + TRUCK_COVER_GAP;
  const boxLiveryX = d.shellX + TRUCK_LIVERY_OFFSET;
  return {
    liveryX,
    archHoleOuterX: cover,
    archRimOuterX: cover + RIM_STEP,
    doorFrameOuterX: cover + DOOR_FRAME_STEP,
    doorLeafOuterX: cover + DOOR_LEAF_STEP,
    boxLiveryX,
    boxRailOuterX: boxLiveryX + TRUCK_COVER_GAP,
  };
}

export function truckLayering(spec: StylizedRigSpec): TruckLayering {
  return layeringFor(dimsFor(spec));
}

export interface TruckLiverySegment {
  side: 1 | -1;
  z0: number;
  z1: number;
  y0: number;
  y1: number;
  x: number;
}

export interface TruckLiveryLayout {
  zLo: number;
  zHi: number;
  y0: number;
  y1: number;
  segments: TruckLiverySegment[];
}

export function truckLiverySegmentsFor(d: Dims): TruckLiveryLayout {
  const zLo = d.boxRear + BOX_LIVERY_EDGE;
  const zHi = d.boxFront - BOX_LIVERY_FRONT;
  const fullY0 = d.boxFloor + BOX_LIVERY_BOTTOM;
  const fullY1 = d.boxRoof - BOX_LIVERY_TOP;
  const band = Math.min(fullY1 - fullY0, (zHi - zLo) / TRUCK_LIVERY_ASPECT);
  const mid = (fullY0 + fullY1) / 2;
  const y0 = mid - band / 2;
  const y1 = mid + band / 2;
  const x = layeringFor(d).boxLiveryX;
  const segments = ([1, -1] as const).map((side): TruckLiverySegment => ({ side, z0: zLo, z1: zHi, y0, y1, x }));
  return { zLo, zHi, y0, y1, segments };
}

export function truckLiverySegments(spec: StylizedRigSpec, _slots: readonly StylizedWheelSlot[]): TruckLiveryLayout {
  return truckLiverySegmentsFor(dimsFor(spec));
}

export function truckLiveryOutline(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): Pt[] {
  const { zLo, zHi, y0, y1 } = truckLiverySegments(spec, slots);
  return [[zLo, y0], [zHi, y0], [zHi, y1], [zLo, y1]];
}
