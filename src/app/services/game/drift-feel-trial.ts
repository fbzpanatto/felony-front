import { signal } from '@angular/core';
import { CONFIG } from '../../models/constants';

/** In the order of DRIFT_MODES: the base physics comes first. */
const FEELS = ['now', 'pendulum', 'swift', 'weighty'] as const;

export type DriftFeel = typeof FEELS[number];

export const driftFeel = signal<DriftFeel>(FEELS[CONFIG.DRIFT_MODE]);

export function setDriftFeel(feel: DriftFeel): void {
  CONFIG.DRIFT_MODE = FEELS.indexOf(feel);
  driftFeel.set(feel);
}
