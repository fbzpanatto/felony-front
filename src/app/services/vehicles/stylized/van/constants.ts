import { StylizedRigSpec } from '../types';

export const VAN_LIVERY_OFFSET = 0.012;
export const VAN_COVER_GAP = 0.010;

export const SHELL_INSET = 0.04;
export const L1_GAP = 0.02;
export const SHELL_EDGE = 0.045;

export const BOTTOM_RATIO = 0.145;
export const NOSE_TOP_RATIO = 0.43;
export const COWL_RATIO = 0.53;
export const HOOD_LENGTH = 0.95;
export const SCREEN_TOP_RATIO = 0.77;
export const SCREEN_RAKE = 1.04;
export const ROOF_CAP_DEPTH = 0.55;
export const ROOF_RATIO = 0.985;

export const ROOF_REAR_INSET = 0.10;
export const REAR_ROOF_DROP = 0.14;
export const BELT_RATIO = 0.55;
export const WIN_TOP_RATIO = 0.765;
export const BUMPER_TOP_RATIO = 0.30;
export const LAMP_Y_RATIO = 0.365;
export const WHEEL_ARCH_CROWN_RATIO = 0.41;

export const SKIRT_H = 0.13;
export const RAIL_H = 0.045;
export const SEAM_W = 0.012;
export const RUBBER_W = 0.045;
export const DOOR_FRAME_STEP = 0.003;
export const DOOR_LEAF_STEP = 0.014;
export const RIM_STEP = 0.025;
export const EMBED = 0.01;
export const WINDOW_RUBBER = 0.032;

export const WHEEL_TUCK = 0.22;
export const WHEEL_HALF_FACTOR = 0.56;
export const WELL_CLEARANCE = 0.06;
export const LINER_INSET = 0.004;
export const LINER_THICK = 0.02;
export const LINER_WALL_GAP = 0.01;
export const ARCH_RX = 1.20;
export const ARCH_RY = 1.16;
export const ARCH_LIP_CROWN = 0.055;
export const ARCH_LIP_BOTTOM = 0.10;
export const ARCH_HOLE_INSET = 0.02;
export const ARCH_RIM_WIDTH = 0.15;
export const ARCH_RIM_BEVEL = 0.015;
export const ARCH_DIVISIONS = 18;

export const CAB_PILLAR_W = 0.06;
export const CAB_GLASS_SPAN = 1.05;
export const CAB_SEAM_GAP = 0.04;
export const SLIDER_GAP = 0.06;
export const SLIDER_SPAN = 1.32;

export const DECAL_HEIGHT_RATIO = 0.470;
export const DECAL_BOTTOM_RATIO = 0.345;
export const DECAL_Z_INSET = 0.45;

export interface Dims {
  len: number;
  wid: number;
  hgt: number;
  half: number;
  hw: number;
  shellX: number;
  l1: number;
  bottom: number;
  noseTop: number;
  cowlZ: number;
  cowlY: number;
  screenTopZ: number;
  screenTopY: number;
  roofFrontZ: number;
  roofY: number;
  belt: number;
  winTop: number;
  bumperTop: number;
  lampY: number;
  frontSurf: number;
  rearSurf: number;
}

export function dimsFor(spec: StylizedRigSpec): Dims {
  const half = spec.len / 2;
  const hw = spec.wid / 2;
  const shellX = hw - SHELL_INSET;
  const cowlZ = half - SHELL_EDGE - HOOD_LENGTH;
  const cowlY = spec.hgt * COWL_RATIO;
  const screenTopY = spec.hgt * SCREEN_TOP_RATIO;
  const screenTopZ = cowlZ - SCREEN_RAKE * (screenTopY - cowlY);
  return {
    len: spec.len,
    wid: spec.wid,
    hgt: spec.hgt,
    half,
    hw,
    shellX,
    l1: shellX + L1_GAP,
    bottom: spec.hgt * BOTTOM_RATIO,
    noseTop: spec.hgt * NOSE_TOP_RATIO,
    cowlZ,
    cowlY,
    screenTopZ,
    screenTopY,
    roofFrontZ: screenTopZ - ROOF_CAP_DEPTH,
    roofY: spec.hgt * ROOF_RATIO,
    belt: spec.hgt * BELT_RATIO,
    winTop: spec.hgt * WIN_TOP_RATIO,
    bumperTop: spec.hgt * BUMPER_TOP_RATIO,
    lampY: spec.hgt * LAMP_Y_RATIO,
    frontSurf: half - SHELL_EDGE,
    rearSurf: -(half - SHELL_EDGE),
  };
}

export interface VanLayering {
  liveryX: number;
  archHoleOuterX: number;
  archRimOuterX: number;
  doorFrameOuterX: number;
  doorLeafOuterX: number;
}

export function layeringFor(d: Dims): VanLayering {
  const liveryX = d.shellX + VAN_LIVERY_OFFSET;
  const cover = liveryX + VAN_COVER_GAP;
  return {
    liveryX,
    archHoleOuterX: cover,
    archRimOuterX: cover + RIM_STEP,
    doorFrameOuterX: cover + DOOR_FRAME_STEP,
    doorLeafOuterX: cover + DOOR_LEAF_STEP,
  };
}

/** Retângulo chapado do flanco onde a livery de textura é aplicada (2:1 para não esticar). */
export interface FlankPanel {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
}

export function flankPanelFor(d: Dims): FlankPanel {
  const height = d.hgt * DECAL_HEIGHT_RATIO;
  const width = height * 2;
  const z0 = -d.half + DECAL_Z_INSET;
  return {
    x: layeringFor(d).liveryX,
    y: d.bottom + d.hgt * DECAL_BOTTOM_RATIO + height / 2,
    z: z0 + width / 2,
    width,
    height,
  };
}
