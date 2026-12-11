import { Pt } from '../types';
import { HullShape, bezierLine } from '../loft/hull';
import { CabinShape } from '../loft/cabin';
import { archStyle } from '../loft/standard';
import { cubicSamples } from '../kit';

export const WHEEL_TUCK = 0.24;
export const COWL_Z = 0.98;
export const FRONT_BUMPER_Y = 0.60;
export const REAR_BUMPER_Y = 0.665;
export const ARCH_LIP = 0x0a0c12;

const ARCH_STYLE = archStyle({ tuck: WHEEL_TUCK, steerMax: 0.52, divisions: 18 });

export const SHOGUN_HULL: HullShape = {
  noseInset: 0.07,
  frontFlare: 0.035,
  rearFlare: 0.04,
  ridges: [],
  sideFolds: [
    { at: 0.84, amp: 0.028, reachA: 0.06, reachB: 0.28, zFrom: -2.2, zTo: 2.2 },
    { at: 0.62, amp: 0.012, reachA: 0.12, reachB: 0.14, zFrom: -1.5, zTo: 1.3, fade: 0.25 },
    { at: 0.40, amp: -0.012, reachA: 0.10, reachB: 0.06, zFrom: -1.45, zTo: 1.25, fade: 0.2 },
  ],
  topFolds: [
    { at: 0.58, amp: 0.016, reachA: 0.13, reachB: 0.20, zFrom: 1.0, zTo: 2.1 },
  ],
  powerUp: 7.5,
  powerLow: 9,
  noseLen: 0.52,
  nosePower: 3,
  widthNoseLen: 0.68,
  widthNosePower: 2.7,
  tailLen: 0.44,
  tailPower: 4.5,
  tailWidthPower: 4.2,
  rockerY: 0.20,
  sectionBottom: 0.07,
  linerX: 0.88,
  archStyle: ARCH_STYLE,
  dome: { halfWidth: 0.40, height: 0.016, frontZ: 2.10, rearZ: 1.02 },
  topLine: (rearZ, noseZ) => bezierLine(
    [rearZ, 0.98],
    [[-2.28, 1.03], [-2.22, 1.075], [-2.10, 1.09]],
    [[-1.95, 1.115], [-1.75, 1.135], [-1.58, 1.135]],
    [[-1.30, 1.135], [-0.95, 1.05], [-0.3, 1.005]],
    [[0.2, 0.995], [0.6, 1.0], [COWL_Z, 1.02]],
    [[1.25, 1.005], [1.85, 0.945], [noseZ, 0.85]],
  ),
  widthLine: (hw, rearZ, noseZ) => {
    const w = hw - 0.07;
    return bezierLine(
      [rearZ, w - 0.02],
      [[-1.3, w + 0.005], [-0.6, w - 0.02], [0, w - 0.02]],
      [[0.6, w - 0.02], [1.3, w], [noseZ, w - 0.03]],
    );
  },
  centerLine: (rearZ, noseZ) => [[rearZ, 0.56], [-1.4, 0.52], [1.4, 0.50], [noseZ, 0.50]],
};

const BASE_Y = 0.80;
const ROOF_INSET = 0.03;
export const ROOF_FRONT_Z = 0.12;
const ROOF_PEAK_Z = -0.25;
const ROOF_REAR_Z = -0.72;
const REAR_Z = -1.62;

export const SCREEN_TOP_Z = ROOF_FRONT_Z + 0.21;

export const SHOGUN_CABIN: CabinShape = {
  baseY: BASE_Y,
  halfWidth: 0.88,
  lean: 0.24,
  power: 4.2,
  screenSweep: 0.26,
  rearSweep: 0.18,
  frontZ: COWL_Z + 0.10,
  rearZ: REAR_Z,
  roofFrontZ: ROOF_FRONT_Z,
  roofRearZ: ROOF_REAR_Z,
  roofPeakZ: ROOF_PEAK_Z,
  roofDip: 0,
  screen: { baseV: 0.52, topV: 0.44, topZ: SCREEN_TOP_Z },
  rearScreen: { baseV: 0.52, topV: 0.44, topZ: ROOF_REAR_Z - 0.10 },
  window: { topV: 0.60, beltY: 0.985, seal: 0.024, rearTopZ: -0.84, rearBottomZ: -1.24, pillarZ: -0.54, pillarHalf: 0.032 },
  roofLine: (roof) => {
    const top = roof - ROOF_INSET;
    const peak: Pt = [ROOF_PEAK_Z, top];
    const start: Pt = [REAR_Z, 1.13];
    const rearTop: Pt = [ROOF_REAR_Z, top - 0.01];
    const front: Pt = [ROOF_FRONT_Z, top - 0.025];
    return [
      start,
      ...cubicSamples(start, [-1.40, 1.25], [-1.0, 1.43], rearTop, 14),
      ...cubicSamples(rearTop, [-0.58, top - 0.002], [-0.42, top], peak, 6),
      ...cubicSamples(peak, [-0.08, top], [0.03, top - 0.008], front, 6),
      ...cubicSamples(front, [0.30, top - 0.09], [0.70, 1.20], [COWL_Z + 0.10, 0.99], 10),
    ];
  },
};
