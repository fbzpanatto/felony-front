import { CONFIG } from '../../../models/constants';
import { COP_CLASS_MIX, COP_CLASS_ORDER, COP_CLASSES, type CopClassId, type CopClassTuning } from '../../../models/police-constants';
import type { VehicleSpec } from '../../../models/types';
import { clamp } from '../../../models/utils';

export interface CopClass extends CopClassTuning {
  readonly id: CopClassId;
  readonly patrolSpec: VehicleSpec;
  readonly pursuitSpec: VehicleSpec;
}

export type CopClasses = Readonly<Record<CopClassId, CopClass>>;

const PURSUIT_STEER_RATE = 1.2;
const PURSUIT_STEER_MAX = 1.06;

function pursuitSpecOf(base: VehicleSpec): VehicleSpec {
  return { ...base, steerRate: base.steerRate * PURSUIT_STEER_RATE, steerMax: base.steerMax * PURSUIT_STEER_MAX };
}

export function buildCopClasses(): CopClasses {
  const build = (id: CopClassId): CopClass => {
    const tuning = COP_CLASSES[id];
    const patrolSpec: VehicleSpec = { ...CONFIG.VEHICLES[tuning.type], ...tuning.spec };
    return { ...tuning, id, patrolSpec, pursuitSpec: pursuitSpecOf(patrolSpec) };
  };
  return { medium: build('medium'), heavy: build('heavy'), fast: build('fast') };
}

export function copClassWeight(id: CopClassId, playerTop: number, heat: number): number {
  const { slowTop, fastTop, weights } = COP_CLASS_MIX;
  const speed = clamp((playerTop - slowTop) / (fastTop - slowTop), 0, 1);
  const pressure = clamp((heat - 1) / 4, 0, 1);
  const w = weights[id];
  return Math.max(0, w.base + w.speed * speed + w.heat * pressure);
}

export function pickCopClass(classes: CopClasses, roll: number, playerTop: number, heat: number): CopClass {
  let total = 0;
  for (const id of COP_CLASS_ORDER) total += copClassWeight(id, playerTop, heat);
  let at = roll * total;
  for (const id of COP_CLASS_ORDER) {
    at -= copClassWeight(id, playerTop, heat);
    if (at < 0) return classes[id];
  }
  return classes.medium;
}
