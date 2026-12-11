import { Pt } from '../types';
import { HullShape, bezierLine } from '../loft/hull';
import { CabinShape } from '../loft/cabin';
import { archStyle } from '../loft/standard';
import { cubicSamples } from '../kit';

export const WHEEL_TUCK = 0.235;
export const COWL_Z = 0.92;

const ARCH_STYLE = archStyle({ tuck: WHEEL_TUCK, steerMax: 0.65, divisions: 10 });

export const RONIN_HULL: HullShape = {
  noseInset: 0.056,
  frontFlare: 0.05,
  rearFlare: 0.052,
  ridges: [],
  sideFolds: [
    { at: 0.80, slope: 0.012, amp: 0.026, reachA: 0.07, reachB: 0.24, zFrom: -2.2, zTo: 2.0 },
    { at: 0.56, slope: -0.03, amp: -0.018, reachA: 0.16, reachB: 0.06, zFrom: -1.5, zTo: 1.15, fade: 0.25 },
  ],
  topFolds: [
    { at: 0.60, amp: 0.016, reachA: 0.12, reachB: 0.22, zFrom: 0.98, zTo: 2.05 },
  ],
  powerUp: 7,
  powerLow: 9,
  noseLen: 0.60,
  nosePower: 3,
  widthNoseLen: 0.60,
  widthNosePower: 3,
  tailLen: 0.44,
  tailPower: 4.2,
  tailWidthPower: 5.5,
  rockerY: 0.19,
  sectionBottom: 0.07,
  linerX: 0.88,
  archStyle: ARCH_STYLE,
  dome: { halfWidth: 0.36, height: 0.028, frontZ: 2.10, rearZ: 1.02 },
  topLine: (rearZ, noseZ) => bezierLine(
    [rearZ, 1.00],
    [[-2.10, 1.03], [-1.90, 1.03], [-1.60, 1.02]],
    [[-0.60, 0.98], [0.20, 0.96], [COWL_Z, 0.95]],
    [[1.30, 0.945], [1.85, 0.91], [noseZ, 0.79]],
  ),
  widthLine: (hw, rearZ, noseZ) => {
    const w = hw - 0.08;
    return bezierLine(
      [rearZ, w - 0.02],
      [[-1.5, w + 0.01], [-0.7, w - 0.03], [0, w - 0.035]],
      [[0.6, w - 0.035], [1.4, w], [noseZ, w - 0.05]],
    );
  },
  centerLine: (rearZ, noseZ) => [[rearZ, 0.62], [-1.4, 0.52], [1.4, 0.48], [noseZ, 0.46]],
};

const BASE_Y = 0.80;
const ROOF_FRONT_Z = 0.10;
const ROOF_PEAK_Z = -0.34;
const ROOF_REAR_Z = -0.80;
const REAR_Z = -2.02;

export const RONIN_CABIN: CabinShape = {
  baseY: BASE_Y,
  halfWidth: 0.87,
  lean: 0.20,
  power: 3.8,
  screenSweep: 0.30,
  rearSweep: 0.20,
  frontZ: COWL_Z + 0.12,
  rearZ: REAR_Z,
  roofFrontZ: ROOF_FRONT_Z,
  roofRearZ: ROOF_REAR_Z,
  roofPeakZ: ROOF_PEAK_Z,
  roofDip: 0.012,
  screen: { baseV: 0.52, topV: 0.46, topZ: ROOF_FRONT_Z + 0.06 },
  rearScreen: { baseV: 0.52, topV: 0.44, topZ: ROOF_REAR_Z - 0.08 },
  window: { topV: 0.60, beltY: 1.0, rearTopZ: -0.72, rearBottomZ: -1.22 },
  roofLine: (roof) => {
    const peak: Pt = [ROOF_PEAK_Z, roof];
    const start: Pt = [REAR_Z, 0.94];
    const rearTop: Pt = [ROOF_REAR_Z, roof - 0.05];
    const front: Pt = [ROOF_FRONT_Z, roof - 0.06];
    return [
      start,
      ...cubicSamples(start, [-1.62, 1.02], [-1.20, 1.26], rearTop, 12),
      ...cubicSamples(rearTop, [-0.68, roof - 0.015], [-0.50, roof], peak, 6),
      ...cubicSamples(peak, [-0.16, roof], [-0.02, roof - 0.02], front, 6),
      ...cubicSamples(front, [0.30, roof - 0.15], [0.68, 1.12], [COWL_Z + 0.12, 0.94], 10),
    ];
  },
};
