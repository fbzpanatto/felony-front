import { StylizedRigSpec } from '../types';
import { WheelArchStyle } from '../arches';

export const WHEEL_TUCK = 0.205;
export const STEER_MAX = 0.52;
export const COWL_Z = 0.98;
export const ROOF_FRONT_Z = 0.30;
export const ROOF_PEAK_Z = -0.38;
export const ROOF_REAR_Z = -1.08;
export const CABIN_REAR_Z = -1.74;
export const BELT_Y = 1.0;
export const ROCKER_Y = 0.21;
export const TAXI_SIGN_H = 0.16;

export const SLAB_BEVEL = 0.07;
export const CORE_BEVEL = 0.05;
export const CABIN_BEVEL = 0.09;

const SHELL_INSET = 0.035;
const CABIN_INSET = 0.135;
const FRONT_CAP_START = 1.94;
const REAR_CAP_START = 1.95;
const CAP_TIP_INSET = 0.03;

export const ARCH_STYLE: WheelArchStyle = {
  rxFactor: 1.14,
  ryFactor: 1.12,
  crownLip: 0.048,
  lipBottom: 0.09,
  holeInset: 0.012,
  rimWidth: 0.05,
  rimBevel: 0.008,
  linerInset: 0.004,
  linerThick: 0.02,
  wallGap: 0.01,
  clearance: 0.045,
  tuck: WHEEL_TUCK,
  steerMax: STEER_MAX,
  divisions: 8,
};

export interface Dims {
  len: number;
  wid: number;
  hgt: number;
  half: number;
  hw: number;
  shellX: number;
  cabHW: number;
  bottom: number;
  frontStart: number;
  rearStart: number;
  tipZ: number;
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
    cabHW: shellX - CABIN_INSET,
    bottom: ROCKER_Y,
    frontStart: FRONT_CAP_START,
    rearStart: REAR_CAP_START,
    tipZ: half - CAP_TIP_INSET,
  };
}
