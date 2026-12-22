import { signal } from '@angular/core';
import { CONFIG } from '../../models/constants';

export type DriftFeel = 'now' | 'before';

const NOW = {
  DRIFT_THROTTLE_LINEARITY: CONFIG.DRIFT_THROTTLE_LINEARITY,
  DRIFT_THROTTLE_FALL: CONFIG.DRIFT_THROTTLE_FALL,
  DRIFT_STEER_LINEARITY: CONFIG.DRIFT_STEER_LINEARITY,
  DRIFT_EDGE_GRACE: CONFIG.DRIFT_EDGE_GRACE,
};
const BEFORE = { DRIFT_THROTTLE_LINEARITY: 7, DRIFT_THROTTLE_FALL: 0, DRIFT_STEER_LINEARITY: CONFIG.STEER_BASE_LINEARITY, DRIFT_EDGE_GRACE: 0 };

export const driftFeel = signal<DriftFeel>('now');

export function setDriftFeel(feel: DriftFeel): void {
  Object.assign(CONFIG, feel === 'before' ? BEFORE : NOW);
  driftFeel.set(feel);
}
