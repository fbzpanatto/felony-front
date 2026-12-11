import { StylizedRigSpec } from '../types';
import {
  BELT_RATIO,
  BOTTOM_RATIO,
  BUMPER_TOP_RATIO,
  L1_GAP,
  LAMP_RATIO,
  ROOF_RATIO,
  SCREEN_BASE_RATIO,
  SHELL_INSET,
  SURF_INSET,
  WIN_TOP_RATIO,
} from './constants';

export interface Dims {
  len: number;
  wid: number;
  hgt: number;
  half: number;
  hw: number;
  shellX: number;
  l1: number;
  bottom: number;
  bumperTop: number;
  lamp: number;
  screenBase: number;
  belt: number;
  winTop: number;
  roof: number;
  frontSurf: number;
  rearSurf: number;
}

export function dimsFor(spec: StylizedRigSpec): Dims {
  const half = spec.len / 2;
  const hw = spec.wid / 2;
  const shellX = hw - SHELL_INSET;
  return {
    len: spec.len,
    wid: spec.wid,
    hgt: spec.hgt,
    half,
    hw,
    shellX,
    l1: shellX + L1_GAP,
    bottom: spec.hgt * BOTTOM_RATIO,
    bumperTop: spec.hgt * BUMPER_TOP_RATIO,
    lamp: spec.hgt * LAMP_RATIO,
    screenBase: spec.hgt * SCREEN_BASE_RATIO,
    belt: spec.hgt * BELT_RATIO,
    winTop: spec.hgt * WIN_TOP_RATIO,
    roof: spec.hgt * ROOF_RATIO,
    frontSurf: half - SURF_INSET,
    rearSurf: -(half - SURF_INSET),
  };
}
