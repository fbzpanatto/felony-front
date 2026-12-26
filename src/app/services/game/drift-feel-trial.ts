import { signal } from '@angular/core';
import { CONFIG } from '../../models/constants';

export type DriftFeel = 'now' | 'before' | 'counter';

const NOW = {
  DRIFT_THROTTLE_LINEARITY: CONFIG.DRIFT_THROTTLE_LINEARITY,
  DRIFT_THROTTLE_FALL: CONFIG.DRIFT_THROTTLE_FALL,
  DRIFT_STEER_LINEARITY: CONFIG.DRIFT_STEER_LINEARITY,
  DRIFT_EDGE_GRACE: CONFIG.DRIFT_EDGE_GRACE,
  DRIFT_FRONT_PULL: CONFIG.DRIFT_FRONT_PULL,
};
const BEFORE = { ...NOW, DRIFT_THROTTLE_LINEARITY: 7, DRIFT_THROTTLE_FALL: 0, DRIFT_STEER_LINEARITY: CONFIG.STEER_BASE_LINEARITY, DRIFT_EDGE_GRACE: 0 };
/** The front wheels pull where they really point, so countersteer holds the slide. */
const COUNTER = { ...NOW, DRIFT_FRONT_PULL: 0.65 };
const FEELS: Readonly<Record<DriftFeel, typeof NOW>> = { now: NOW, before: BEFORE, counter: COUNTER };

export const driftFeel = signal<DriftFeel>('now');

export function setDriftFeel(feel: DriftFeel): void {
  Object.assign(CONFIG, FEELS[feel]);
  driftFeel.set(feel);
}
