import { StylizedRigSpec, StylizedWheelSlot } from '../types';

/**
 * Medidas da moto em escala de jogo. Comprimento e altura vêm de
 * `CONFIG.VEHICLES`; entre-eixos, roda e pneu vêm da ficha da moto real
 * (600 esportiva, entre-eixos 1,40 m, 120/70-17 na frente e 180/55-17 atrás)
 * multiplicados por escala = comprimento do jogo / comprimento real.
 */
export interface MotoLayout {
  len: number;
  wid: number;
  hgt: number;
  /** Centro do eixo dianteiro (z). */
  zF: number;
  /** Centro do eixo traseiro (z). */
  zR: number;
  rF: number;
  rR: number;
  wF: number;
  wR: number;
  /** Inclinação do eixo de direção, em radianos. */
  rake: number;
  /** Ponto do eixo de direção na altura do solo. */
  zGround: number;
}

const RAKE = (24 * Math.PI) / 180;
const TRAIL = 0.10;

export function motoLayout(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): MotoLayout {
  const front = slots.find((s) => s.front) ?? slots[0];
  const rear = slots.find((s) => !s.front) ?? slots[slots.length - 1];
  const zF = front?.z ?? spec.len * 0.34;
  return {
    len: spec.len,
    wid: spec.wid,
    hgt: spec.hgt,
    zF,
    zR: rear?.z ?? -spec.len * 0.34,
    rF: front?.r ?? 0.31,
    rR: rear?.r ?? 0.315,
    wF: front?.w ?? 0.125,
    wR: rear?.w ?? 0.185,
    rake: RAKE,
    zGround: zF + TRAIL,
  };
}

/** z do eixo de direção na altura y (o eixo cai para trás conforme sobe). */
export function steerAxisZ(l: MotoLayout, y: number): number {
  return l.zGround - y * Math.tan(l.rake);
}

/** Ponto de pivô da direção: no topo do tubo de direção. */
export function steerPivot(l: MotoLayout): readonly [number, number, number] {
  const y = 0.905;
  return [0, y, steerAxisZ(l, y)];
}

/** Offsets dos tubos do garfo em relação ao eixo de direção (avanço da mesa). */
export const FORK_OFFSET = 0.038;
export const FORK_X = 0.098;
