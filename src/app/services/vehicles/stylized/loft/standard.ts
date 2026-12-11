import { WheelArchStyle } from '../arches';

export const SEAM_W = 0.009;
export const SEAM_LIFT = 0;
export const A_PILLAR_W = 0.075;

export type ArchTuning = Pick<WheelArchStyle, 'tuck' | 'steerMax' | 'divisions'>;

/** Caixa de roda da fábrica: cada carro escolhe só o que depende dele. */
export function archStyle(tuning: ArchTuning): WheelArchStyle {
  return {
    rxFactor: 1.14,
    ryFactor: 1.12,
    crownLip: 0.03,
    lipBottom: 0.05,
    holeInset: 0.03,
    rimWidth: 0.04,
    rimBevel: 0.008,
    linerInset: 0.004,
    linerThick: 0.02,
    wallGap: 0.01,
    clearance: 0.05,
    ...tuning,
  };
}
