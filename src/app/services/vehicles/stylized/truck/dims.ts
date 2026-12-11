import { StylizedRigSpec } from '../types';
import {
  BOX_FLOOR_RATIO,
  BOX_GAP,
  BOX_REAR_INSET,
  BOX_SHELL_INSET,
  CAB_BOTTOM_RATIO,
  CAB_HALF_WIDTH_RATIO,
  CAB_LEN,
  CAB_ROOF_RATIO,
  CAB_SHELL_INSET,
  NOSE_INSET,
  SCREEN_BASE_RATIO,
  SCREEN_TOP_DROP,
  SIDE_WINDOW_LIFT,
  SIDE_WINDOW_TOP_DROP,
  UNDERBODY_H,
  UNDERBODY_TUCK,
} from './constants';

export interface Dims {
  len: number;
  wid: number;
  hgt: number;
  half: number;
  hw: number;
  shellX: number;
  cabHW: number;
  cabShellX: number;
  cabFront: number;
  cabRear: number;
  cabBottom: number;
  cabRoof: number;
  screenBase: number;
  screenTop: number;
  belt: number;
  winTop: number;
  boxFront: number;
  boxRear: number;
  boxFloor: number;
  boxRoof: number;
  lamp: number;
  bumperBottom: number;
  bumperTop: number;
}

export function dimsFor(spec: StylizedRigSpec): Dims {
  const half = spec.len / 2;
  const hw = spec.wid / 2;
  const cabFront = half - NOSE_INSET;
  const cabRear = cabFront - CAB_LEN;
  const boxFront = cabRear - BOX_GAP;
  const boxRear = -(half - BOX_REAR_INSET);
  const cabRoof = spec.hgt * CAB_ROOF_RATIO;
  const screenBase = spec.hgt * SCREEN_BASE_RATIO;
  const screenTop = cabRoof - SCREEN_TOP_DROP;
  return {
    len: spec.len,
    wid: spec.wid,
    hgt: spec.hgt,
    half,
    hw,
    shellX: hw - BOX_SHELL_INSET,
    cabHW: spec.wid * CAB_HALF_WIDTH_RATIO,
    cabShellX: spec.wid * CAB_HALF_WIDTH_RATIO - CAB_SHELL_INSET,
    cabFront,
    cabRear,
    cabBottom: spec.hgt * CAB_BOTTOM_RATIO,
    cabRoof,
    screenBase,
    screenTop,
    belt: screenBase + SIDE_WINDOW_LIFT,
    winTop: screenTop - SIDE_WINDOW_TOP_DROP,
    boxFront,
    boxRear,
    boxFloor: spec.hgt * BOX_FLOOR_RATIO,
    boxRoof: spec.hgt,
    lamp: spec.hgt * 0.27,
    bumperBottom: spec.hgt * 0.11,
    bumperTop: spec.hgt * 0.21,
  };
}

export function truckCabRoof(spec: StylizedRigSpec): number {
  return dimsFor(spec).cabRoof;
}

export function truckCabRear(spec: StylizedRigSpec): number {
  return dimsFor(spec).cabRear;
}

export function truckBoxFront(spec: StylizedRigSpec): number {
  return dimsFor(spec).boxFront;
}

export function truckBoxFloor(spec: StylizedRigSpec): number {
  return dimsFor(spec).boxFloor;
}

export function underbodyBottomFor(d: Dims): number {
  return d.boxFloor - UNDERBODY_H - UNDERBODY_TUCK;
}

export function truckUnderbodyBottom(spec: StylizedRigSpec): number {
  return underbodyBottomFor(dimsFor(spec));
}
