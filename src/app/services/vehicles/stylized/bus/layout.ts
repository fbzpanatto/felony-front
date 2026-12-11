import { Pt, StylizedRigSpec } from '../types';
import { Dims, dimsFor } from './dims';
import {
  BUS_COVER_GAP,
  BUS_LIVERY_OFFSET,
  DOOR_FRAME_STEP,
  DOOR_LEAF_STEP,
  RIM_STEP,
  WINDOW_FRONT_INSET,
  WINDOW_REAR_INSET,
} from './constants';

export interface BusLayering {
  liveryX: number;
  archHoleOuterX: number;
  archRimOuterX: number;
  doorFrameOuterX: number;
  doorLeafOuterX: number;
}

export function layeringFor(d: Dims): BusLayering {
  const liveryX = d.shellX + BUS_LIVERY_OFFSET;
  const cover = liveryX + BUS_COVER_GAP;
  return {
    liveryX,
    archHoleOuterX: cover,
    archRimOuterX: cover + RIM_STEP,
    doorFrameOuterX: cover + DOOR_FRAME_STEP,
    doorLeafOuterX: cover + DOOR_LEAF_STEP,
  };
}

export function busLayering(spec: StylizedRigSpec): BusLayering {
  return layeringFor(dimsFor(spec));
}

export function sideWindowRange(d: Dims): Pt {
  return [-d.half + WINDOW_REAR_INSET, d.half - WINDOW_FRONT_INSET];
}

export { freeSpans } from '../kit';
