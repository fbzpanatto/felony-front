import { clamp } from './utils';
import type { Vehicle } from './vehicle';

/**
 * CURSO DA SUSPENSÃO — o quanto o CHASSI mergulha/rola sobre as rodas.
 *
 * Números de carro de rua e DELIBERADAMENTE macios: ~2,3° de pitch e ~3,7° de
 * rolagem no curso nominal. O valor original (0,10/0,13 rad) era ~3× isso e,
 * aplicado ao carro inteiro em torno do chão, enterrava o para-choque no
 * asfalto a cada freada. A rolagem da MOTO é outra: ela inclina inteira.
 */
export const SUSPENSION_TRAVEL = {
  /** Pitch por g longitudinal (acelerar/frear). */
  pitchPerG: 0.030,
  pitchLimit: 0.040,
  /** Agachamento extra da traseira com nitro aceso. */
  nitroSquat: 0.022,
  /** Rolagem por g lateral (curva). */
  rollPerG: 0.040,
  rollLimit: 0.065,
} as const;

/** Quão rápido o chassi assenta (1/s). Menor = transferência mais macia. */
const SUSPENSION_PITCH_SETTLE = 4;
const SUSPENSION_ROLL_SETTLE = 6.5;
const CHASSIS_PITCH_SCALE = 0.5;

const BIKE_PITCH_SETTLE = 5.5;
const BIKE_LEAN_PER_G = 0.085;
export const BIKE_LEAN_LIMIT = 0.13;

export function updatePitch(vehicle: Vehicle, accelReal: number, throttle: number, isBike: boolean, dt: number): void {
  const nitroSquat = vehicle.speedMult > 1 ? SUSPENSION_TRAVEL.nitroSquat * throttle : 0;
  const targetPitch = clamp(
    -(accelReal / 9.81) * SUSPENSION_TRAVEL.pitchPerG - nitroSquat,
    -SUSPENSION_TRAVEL.pitchLimit - nitroSquat, SUSPENSION_TRAVEL.pitchLimit,
  ) * (isBike ? 1 : CHASSIS_PITCH_SCALE);
  vehicle.pitch += (targetPitch - vehicle.pitch) * (isBike ? BIKE_PITCH_SETTLE : SUSPENSION_PITCH_SETTLE) * dt;
}

export function updateRoll(vehicle: Vehicle, yaw: number, isBike: boolean, dt: number): void {
  const lateralG = (yaw * vehicle.speed + vehicle.lateral * 0.6) / 9.81;
  const rollG = vehicle.drifting && vehicle.driftSide !== 0 ? Math.abs(lateralG) * vehicle.driftSide : lateralG;
  const leanSign = isBike ? -1.6 : 1;
  const rollTarget = clamp(
    rollG * (isBike ? BIKE_LEAN_PER_G : SUSPENSION_TRAVEL.rollPerG) * leanSign,
    isBike ? -BIKE_LEAN_LIMIT : -SUSPENSION_TRAVEL.rollLimit,
    isBike ? BIKE_LEAN_LIMIT : SUSPENSION_TRAVEL.rollLimit,
  );
  vehicle.roll += (rollTarget - vehicle.roll) * (isBike ? 8 : SUSPENSION_ROLL_SETTLE) * dt;
}
