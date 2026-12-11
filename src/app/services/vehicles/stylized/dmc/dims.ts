import { StylizedRigSpec } from '../types';
import { WheelArchStyle } from '../arches';
import { ClassicDims, classicDims } from '../classic/dims';

export const WHEEL_TUCK = 0.155;
export const STEER_MAX = 0.5;
export const BOTTOM = 0.165;
export const BELT_Y = 0.83;
export const FRONT_START = 2.04;
export const REAR_START = 2.07;

export const BODY_BEVEL = 0.06;
export const CORE_BEVEL = 0.045;
export const CABIN_BEVEL = 0.08;

export const FRONT_AXLE = 0.30;
export const REAR_AXLE = 0.276;
export const TRACK = 1.06;
export const FRONT_R = 0.315;
export const FRONT_W = 0.21;
export const REAR_R = 0.345;
export const REAR_W = 0.25;

export const ARCH_STYLE: WheelArchStyle = {
  rxFactor: 1.11,
  ryFactor: 1.08,
  crownLip: 0.035,
  lipBottom: 0.075,
  holeInset: 0.012,
  rimWidth: 0.045,
  rimBevel: 0.008,
  linerInset: 0.004,
  linerThick: 0.02,
  wallGap: 0.01,
  clearance: 0.045,
  tuck: WHEEL_TUCK,
  steerMax: STEER_MAX,
  divisions: 16,
};

export type Dims = ClassicDims;

export function dimsFor(spec: StylizedRigSpec): Dims {
  return classicDims(spec, {
    bottom: BOTTOM,
    beltY: BELT_Y,
    frontStart: FRONT_START,
    rearStart: REAR_START,
    tipInset: 0.055,
    cabInset: 0.10,
  });
}
