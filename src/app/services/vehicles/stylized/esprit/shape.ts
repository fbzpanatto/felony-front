import { Pt } from '../types';
import { HullShape, bezierLine } from '../loft/hull';
import { CabinShape } from '../loft/cabin';
import { archStyle } from '../loft/standard';
import { cubicSamples } from '../kit';

export const WHEEL_TUCK = 0.21;
export const COWL_Z = 0.86;
export const CREASE_Y = 0.615;
export const ARCH_LIP = 0x111215;

const ARCH_STYLE = archStyle({ tuck: WHEEL_TUCK, steerMax: 0.5, divisions: 18 });

/** Cunha de motor central: capô reto caindo até o bico, vinco na cintura e flancos que entram acima e abaixo dele. */
export const ESPRIT_HULL: HullShape = {
  noseInset: 0.08,
  frontFlare: 0.012,
  rearFlare: 0.016,
  ridges: [],
  tumble: { y: CREASE_Y + 0.01, slope: 0.42 },
  sideFolds: [
    { at: CREASE_Y, slope: 0.006, amp: 0.022, reachA: 0.22, reachB: 0.30, zFrom: -2.24, zTo: 2.20, fade: 0.12 },
  ],
  topFolds: [],
  powerUp: 9,
  powerLow: 4,
  noseLen: 0.40,
  nosePower: 2.5,
  widthNoseLen: 0.30,
  widthNosePower: 5,
  tailLen: 0.20,
  tailPower: 4,
  tailWidthPower: 14,
  rockerY: 0.20,
  sectionBottom: 0.08,
  linerX: 0.84,
  archStyle: ARCH_STYLE,
  topLine: (rearZ, noseZ) => bezierLine(
    [rearZ, 0.866],
    [[-1.90, 0.864], [-1.30, 0.848], [-0.80, 0.838]],
    [[-0.30, 0.828], [0.40, 0.836], [COWL_Z, 0.850]],
    [[1.20, 0.860], [1.70, 0.700], [noseZ, 0.540]],
  ),
  widthLine: (hw, rearZ, noseZ) => {
    const w = hw - 0.02;
    return bezierLine(
      [rearZ, w - 0.012],
      [[-1.60, w], [-0.80, w], [0, w - 0.004]],
      [[0.80, w - 0.008], [1.50, w - 0.020], [noseZ, w - 0.050]],
    );
  },
  centerLine: (rearZ, noseZ) => [
    [rearZ, 0.650], [-1.96, 0.625], [-1.60, 0.612], [0.40, 0.610], [1.50, 0.580], [noseZ, 0.500],
  ],
};

const BASE_Y = 0.80;
const ROOF_FRONT_Z = 0.13;
const ROOF_PEAK_Z = -0.42;
const ROOF_REAR_Z = -0.90;
const CABIN_REAR_Z = -2.15;

export const ESPRIT_CABIN: CabinShape = {
  baseY: BASE_Y,
  halfWidth: 0.90,
  lean: 0.36,
  power: 6,
  screenSweep: 0.10,
  rearSweep: 0.06,
  frontZ: COWL_Z + 0.06,
  rearZ: CABIN_REAR_Z,
  roofFrontZ: ROOF_FRONT_Z,
  roofRearZ: ROOF_REAR_Z,
  roofPeakZ: ROOF_PEAK_Z,
  roofDip: 0,
  screen: { baseV: 0.88, topV: 0.70, topZ: ROOF_FRONT_Z + 0.05 },
  rearScreen: { baseV: 0.64, topV: 0.60, topZ: ROOF_REAR_Z - 0.06, limitZ: -1.86 },
  window: {
    topV: 0.58,
    beltY: 0.862,
    seal: 0.022,
    rearTopZ: -0.90,
    rearBottomZ: -1.00,
    pillarZ: -0.54,
    pillarHalf: 0.034,
    bodyPillar: false,
    corner: 0.04,
  },
  roofLine: (roof) => {
    const peak: Pt = [ROOF_PEAK_Z, roof];
    const start: Pt = [CABIN_REAR_Z, 0.884];
    const rearTop: Pt = [ROOF_REAR_Z, roof - 0.030];
    const front: Pt = [ROOF_FRONT_Z, roof - 0.050];
    return [
      start,
      ...cubicSamples(start, [-1.73, 0.884 + (roof - 0.914) / 3], [-1.32, 0.884 + (roof - 0.914) * 2 / 3], rearTop, 16),
      ...cubicSamples(rearTop, [-0.74, roof - 0.012], [-0.58, roof], peak, 8),
      ...cubicSamples(peak, [-0.20, roof], [-0.02, roof - 0.020], front, 8),
      ...cubicSamples(front, [0.34, roof - 0.110], [0.62, 0.975], [COWL_Z + 0.06, 0.866], 14),
    ];
  },
};
