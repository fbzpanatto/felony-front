import { StylizedRigSpec } from '../types';
import {
  BELT_RATIO,
  BOTTOM_RATIO,
  CABIN_BEVEL,
  CABIN_INSET,
  COWL_Z_RATIO,
  DECK_FRONT_Z_RATIO,
  DECK_RATIO,
  GLASS_REAR_Z_RATIO,
  HOOD_COWL_RATIO,
  HOOD_FRONT_RATIO,
  ROOF_FRONT_Z_RATIO,
  ROOF_PEAK_Z_RATIO,
  ROOF_RATIO,
  ROOF_REAR_Z_RATIO,
  ROCKER_RATIO,
  SHELL_INSET,
  TAIL_TOP_RATIO,
  WINDSHIELD_Z_RATIO,
} from './constants';

export interface Dims {
  len: number;
  wid: number;
  hgt: number;
  half: number;
  hw: number;
  /** Meia-largura da pele da carroceria (face externa do painel lateral). */
  shellX: number;
  /** Meia-largura extrema da cabine: é aí que ficam os vidros laterais. */
  cabinX: number;
  /** Base da cabine, enterrada na carroceria. */
  cabinBase: number;
  bottom: number;
  rocker: number;
  belt: number;
  hoodFront: number;
  hoodCowl: number;
  deck: number;
  tailTop: number;
  roof: number;
  /** Planos de referência das faces dianteira e traseira. */
  frontSurf: number;
  rearSurf: number;
  /** Face onde ficam grades, faróis e lanternas (recuada em relação ao para-choque). */
  frontFace: number;
  tailFace: number;
  cowlZ: number;
  windshieldZ: number;
  roofFrontZ: number;
  roofPeakZ: number;
  roofRearZ: number;
  glassRearZ: number;
  deckFrontZ: number;
}

export function dimsFor(spec: StylizedRigSpec): Dims {
  const half = spec.len / 2;
  const hw = spec.wid / 2;
  const belt = spec.hgt * BELT_RATIO;
  return {
    len: spec.len,
    wid: spec.wid,
    hgt: spec.hgt,
    half,
    hw,
    shellX: hw - SHELL_INSET,
    cabinX: hw - CABIN_INSET,
    cabinBase: belt - CABIN_BEVEL + 0.010,
    bottom: spec.hgt * BOTTOM_RATIO,
    rocker: spec.hgt * ROCKER_RATIO,
    belt,
    hoodFront: spec.hgt * HOOD_FRONT_RATIO,
    hoodCowl: spec.hgt * HOOD_COWL_RATIO,
    deck: spec.hgt * DECK_RATIO,
    tailTop: spec.hgt * TAIL_TOP_RATIO,
    roof: spec.hgt * ROOF_RATIO,
    frontSurf: half - 0.025,
    rearSurf: -(half - 0.025),
    frontFace: half - 0.055,
    tailFace: -(half - 0.055),
    cowlZ: half * COWL_Z_RATIO,
    windshieldZ: half * WINDSHIELD_Z_RATIO,
    roofFrontZ: half * ROOF_FRONT_Z_RATIO,
    roofPeakZ: half * ROOF_PEAK_Z_RATIO,
    roofRearZ: half * ROOF_REAR_Z_RATIO,
    glassRearZ: half * GLASS_REAR_Z_RATIO,
    deckFrontZ: half * DECK_FRONT_Z_RATIO,
  };
}
