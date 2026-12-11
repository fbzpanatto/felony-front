import { StylizedRigSpec } from '../types';

/** Medidas comuns aos carros construídos sobre o módulo `classic`. */
export interface ClassicDims {
  len: number;
  wid: number;
  hgt: number;
  half: number;
  hw: number;
  /** meia-largura da carroceria (sem o pneu) */
  shellX: number;
  /** meia-largura da cabine, na cintura */
  cabHW: number;
  /** altura da caixa de ar / saia */
  bottom: number;
  /** altura da linha de cintura */
  beltY: number;
  /** onde a tampa dianteira começa a fechar */
  frontStart: number;
  /** onde a tampa traseira começa a fechar */
  rearStart: number;
  /** ponta do capô/traseira (dentro do envelope) */
  tipZ: number;
}

export interface ClassicDimsConfig {
  bottom: number;
  beltY: number;
  frontStart: number;
  rearStart: number;
  tipInset: number;
  shellInset?: number;
  cabInset?: number;
}

export function classicDims(spec: StylizedRigSpec, c: ClassicDimsConfig): ClassicDims {
  const half = spec.len / 2;
  const hw = spec.wid / 2;
  const shellX = hw - (c.shellInset ?? 0.035);
  return {
    len: spec.len,
    wid: spec.wid,
    hgt: spec.hgt,
    half,
    hw,
    shellX,
    cabHW: shellX - (c.cabInset ?? 0.10),
    bottom: c.bottom,
    beltY: c.beltY,
    frontStart: c.frontStart,
    rearStart: c.rearStart,
    tipZ: half - c.tipInset,
  };
}
