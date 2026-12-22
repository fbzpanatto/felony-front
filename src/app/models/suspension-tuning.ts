import type { AdvancedField, CarSetup } from './car-setup';

export interface SuspensionTuning {
  readonly frontSpring?: number;
  readonly rearSpring?: number;
  readonly pitchTime: number;
  readonly heightScale: number;
  readonly rollTime: number;
  readonly frontBalance: number;
  readonly rearBalance: number;
}

export function suspensionTuning(
  setup: CarSetup, unlocked: Record<AdvancedField, boolean>,
): SuspensionTuning | undefined {
  const value = (field: AdvancedField): number => unlocked[field] ? setup.advanced?.[field] ?? 0 : 0;
  const front = value('springFront');
  const rear = value('springRear');
  const height = value('rideHeight');
  const frontBar = value('arbFront');
  const rearBar = value('arbRear');
  const frontCamber = value('camberFront');
  const rearCamber = value('camberRear');
  const firmness = setup.suspensao;
  if (!(front || rear || height || frontBar || rearBar || frontCamber || rearCamber || firmness)) return undefined;

  // The stiffer axle carries more lateral load transfer and loses grip.
  const balance = (rearBar - frontBar) * 0.018 + (rear - front) * 0.012;
  return {
    frontSpring: Math.max(.45, 1 + .16 * front + .1 * firmness),
    rearSpring: Math.max(.45, 1 + .16 * rear + .1 * firmness),
    pitchTime: 0.16 / (1 + 0.06 * (front + rear) + 0.08 * firmness),
    heightScale: 1 - 0.045 * height,
    rollTime: 0.2 / (1 + 0.08 * firmness + 0.055 * (frontBar + rearBar) + 0.04 * (front + rear)),
    frontBalance: balance + frontCamber * 0.018,
    rearBalance: -balance + rearCamber * 0.018,
  };
}
