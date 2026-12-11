import * as THREE from 'three';
import { Pt } from '../types';
import { Dims } from './dims';
import { COVER_GAP, LIVERY_OFFSET, PANEL_STEP, RIM_STEP, SEAM_STEP } from './constants';

export interface BavarianLayering {
  /** Face da pele pintada. */
  shellX: number;
  /** Faixa/vinco pintado sobre a pele. */
  liveryX: number;
  /** Anel externo da caixa de roda. */
  archHoleOuterX: number;
  archRimOuterX: number;
  /** Painéis de porta, ombro e soleira. */
  panelX: number;
  /** Frestas e frisos. */
  seamX: number;
}

export function layeringFor(d: Dims): BavarianLayering {
  const liveryX = d.shellX + LIVERY_OFFSET;
  const cover = liveryX + COVER_GAP;
  return {
    shellX: d.shellX,
    liveryX,
    archHoleOuterX: cover,
    archRimOuterX: cover + RIM_STEP,
    // Os painéis da lateral ficam colados na pele: só o anel do arco avança mais.
    panelX: d.shellX + PANEL_STEP + 0.006,
    seamX: d.shellX + SEAM_STEP + 0.004,
  };
}
