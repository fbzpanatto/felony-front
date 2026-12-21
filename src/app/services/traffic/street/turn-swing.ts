import { clamp } from '../../../models/utils';
import type { StreetPath } from './lane-graph';

// Full swing between 30 % and 70 % of the turn, so the ends still meet the lane centres.
export function swingAt(path: StreetPath, at: number): number {
  if (!path.swing) return 0;
  const t = clamp(at/path.length,0,1);
  return path.swing*Math.min(1,t/.3,(1-t)/.3);
}
