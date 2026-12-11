import { Pt } from '../types';
import { HullShape, bezierLine } from '../loft/hull';
import { CabinShape } from '../loft/cabin';
import { archStyle } from '../loft/standard';
import { cubicSamples } from '../kit';

export const WHEEL_TUCK = 0.205;
export const COWL_Z = 0.72;

const ARCH_STYLE = archStyle({ tuck: WHEEL_TUCK, steerMax: 0.52, divisions: 14 });

/** Sedã três volumes de trânsito: capô longo, cabine centrada e porta-malas baixo. */
export const SEDAN_HULL: HullShape = {
  noseInset: 0.058,
  frontFlare: 0.022,
  rearFlare: 0.024,
  ridges: [],
  sideFolds: [
    { at: 0.72, slope: -0.014, amp: 0.022, reachA: 0.05, reachB: 0.24, zFrom: -2.2, zTo: 2.2, fade: 0.12 },
  ],
  topFolds: [
    { at: 0.54, amp: 0.012, reachA: 0.12, reachB: 0.20, zFrom: 0.95, zTo: 2.15 },
  ],
  powerUp: 10,
  powerLow: 10,
  noseLen: 0.24,
  nosePower: 10,
  widthNoseLen: 0.22,
  widthNosePower: 7,
  tailLen: 0.20,
  tailPower: 10,
  tailWidthPower: 12,
  rockerY: 0.205,
  sectionBottom: 0.085,
  linerX: 0.90,
  archStyle: ARCH_STYLE,
  topLine: (rearZ, noseZ) => bezierLine(
    [rearZ, 0.985],
    [[-2.0, 0.995], [-1.5, 0.995], [-1.1, 0.99]],
    [[-0.4, 0.985], [0.3, 0.99], [COWL_Z, 1.0]],
    [[1.3, 0.975], [2.0, 0.905], [noseZ, 0.845]],
  ),
  widthLine: (hw, rearZ, noseZ) => {
    const w = hw - 0.05;
    return bezierLine(
      [rearZ, w - 0.03],
      [[-1.4, w], [-0.6, w - 0.01], [0, w - 0.01]],
      [[0.7, w - 0.01], [1.5, w], [noseZ, w - 0.04]],
    );
  },
  centerLine: (rearZ, noseZ) => [[rearZ, 0.60], [-1.4, 0.57], [1.4, 0.55], [noseZ, 0.545]],
};

const BASE_Y = 0.845;
const ROOF_FRONT_Z = 0.50;
const ROOF_PEAK_Z = -0.20;
const ROOF_REAR_Z = -0.92;
const CABIN_REAR_Z = -1.66;

export const SEDAN_CABIN: CabinShape = {
  baseY: BASE_Y,
  halfWidth: 0.955,
  lean: 0.24,
  power: 6,
  screenSweep: 0.14,
  rearSweep: 0.10,
  frontZ: COWL_Z + 0.16,
  rearZ: CABIN_REAR_Z,
  roofFrontZ: ROOF_FRONT_Z,
  roofRearZ: ROOF_REAR_Z,
  roofPeakZ: ROOF_PEAK_Z,
  roofDip: 0.004,
  skinBias: 2,
  screen: { baseV: 0.54, topV: 0.47, topZ: ROOF_FRONT_Z + 0.06 },
  rearScreen: { baseV: 0.52, topV: 0.44, topZ: ROOF_REAR_Z - 0.07 },
  window: {
    topV: 0.62, beltY: 0.995, seal: 0.022,
    rearTopZ: -1.02, rearBottomZ: -1.36,
    pillarZ: -0.06, pillarHalf: 0.045, corner: 0.03,
  },
  roofLine: (roof) => {
    const peak: Pt = [ROOF_PEAK_Z, roof];
    const start: Pt = [CABIN_REAR_Z, 0.995];
    const rearTop: Pt = [ROOF_REAR_Z, roof - 0.055];
    const front: Pt = [ROOF_FRONT_Z, roof - 0.05];
    return [
      start,
      ...cubicSamples(start, [-1.50, 1.10], [-1.16, roof - 0.16], rearTop, 10),
      ...cubicSamples(rearTop, [-0.80, roof - 0.02], [-0.50, roof], peak, 8),
      ...cubicSamples(peak, [-0.05, roof], [0.20, roof - 0.008], front, 8),
      ...cubicSamples(front, [0.62, roof - 0.11], [0.80, 1.14], [COWL_Z + 0.16, 0.985], 12),
    ];
  },
};
