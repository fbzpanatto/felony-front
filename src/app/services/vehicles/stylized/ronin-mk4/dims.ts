import { StylizedRigSpec, StylizedWheelSlot } from '../types';
import {
  BELT_RATIO,
  BOTTOM_RATIO,
  CABIN_REAR_Z,
  CABIN_WIDTH_RATIO,
  CABIN_BASE_DROP,
  COWL_RATIO,
  COWL_Z,
  DECK_RATIO,
  GLASS_REAR_Z,
  NOSE_RATIO,
  ROOF_FRONT_Z,
  ROOF_RATIO,
  ROOF_REAR_Z,
  SHELL_INSET,
  WHEEL_HALF_FACTOR,
  WHEEL_TUCK,
} from './constants';

export interface Dims {
  len: number;
  wid: number;
  hgt: number;
  half: number;
  hw: number;
  /** meia-largura da superfície da carroçaria */
  shellX: number;
  /** alturas */
  bottom: number;
  noseTop: number;
  cowlY: number;
  belt: number;
  deckY: number;
  roof: number;
  /** estações em z */
  frontZ: number;
  rearZ: number;
  cowlZ: number;
  cabinFrontZ: number;
  roofFrontZ: number;
  roofRearZ: number;
  glassRearZ: number;
  cabinRearZ: number;
  /** cabine */
  cabinHalf: number;
  cabinBase: number;
  /** meia-largura da parede interna da caixa de roda */
  wallX: number;
}

export function wheelCenterX(slot: StylizedWheelSlot): number {
  return Math.abs(slot.x) - WHEEL_TUCK;
}

export function wheelHalfWidth(slot: StylizedWheelSlot): number {
  return slot.w * WHEEL_HALF_FACTOR;
}

export function innerWallX(slots: readonly StylizedWheelSlot[]): number {
  const walls = slots.map((slot) => wheelCenterX(slot) - wheelHalfWidth(slot) - WELL_WALL_GAP);
  return Math.min(...walls);
}

/** folga entre o pneu e a parede interna */
const WELL_WALL_GAP = 0.06;

export function dimsFor(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[] = []): Dims {
  const half = spec.len / 2;
  const hw = spec.wid / 2;
  const belt = spec.hgt * BELT_RATIO;
  const wall = slots.length ? innerWallX(slots) : hw - 0.32;
  const cabinHalf = hw * CABIN_WIDTH_RATIO;

  return {
    len: spec.len,
    wid: spec.wid,
    hgt: spec.hgt,
    half,
    hw,
    shellX: hw - SHELL_INSET,
    bottom: spec.hgt * BOTTOM_RATIO,
    noseTop: spec.hgt * NOSE_RATIO,
    cowlY: spec.hgt * COWL_RATIO,
    belt,
    deckY: spec.hgt * DECK_RATIO,
    roof: spec.hgt * ROOF_RATIO,
    frontZ: half - 0.02,
    rearZ: -(half - 0.02),
    cowlZ: half * COWL_Z,
    cabinFrontZ: half * COWL_Z - 0.07,
    roofFrontZ: half * ROOF_FRONT_Z,
    roofRearZ: -half * ROOF_REAR_Z,
    glassRearZ: -half * GLASS_REAR_Z,
    cabinRearZ: -half * CABIN_REAR_Z,
    cabinHalf: Math.min(cabinHalf, wall + 0.19),
    cabinBase: belt - CABIN_BASE_DROP,
    wallX: Math.min(wall, hw - 0.2),
  };
}

/**
 * Planta do carro: [z/half, largura relativa]. A cintura afina nos pés, mas o
 * carro abre nos quadris traseiros e volta a fechar na ponta — é esse "coke
 * bottle" que faz a silhueta de cima ler como carro, e não como tijolo.
 */
const PLAN_KNOTS: readonly (readonly [number, number])[] = [
  [-1.0, 0.935],
  [-0.86, 0.972],
  [-0.57, 1.0],
  [-0.34, 0.99],
  [0.0, 0.968],
  [0.3, 0.964],
  [0.56, 0.99],
  [0.72, 0.996],
  [0.86, 0.972],
  [0.93, 0.936],
  [1.0, 0.862],
];

export function planFactor(z: number, half: number): number {
  const t = Math.max(-1, Math.min(1, z / half));
  for (let i = 1; i < PLAN_KNOTS.length; i++) {
    const [t1, f1] = PLAN_KNOTS[i];
    if (t > t1) continue;
    const [t0, f0] = PLAN_KNOTS[i - 1];
    const k = t1 === t0 ? 0 : (t - t0) / (t1 - t0);
    return f0 + (f1 - f0) * k;
  }
  return PLAN_KNOTS[PLAN_KNOTS.length - 1][1];
}

/** Meia-largura da carroçaria na estação `z`. */
export function bodyHalfAt(d: Dims, z: number): number {
  return d.shellX * planFactor(z, d.half);
}
