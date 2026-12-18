import type { Vehicle } from '../../models/vehicle';
import { CONFIG } from '../../models/constants';
import { lerp } from '../../models/utils';

export function shakeDriver(t: Vehicle, approach: number): void {
  if (t.role !== 'traffic' || approach < CONFIG.TRAFFIC_SHAKEN_SPEED) return;
  t.shakenT = t.driver === 'nervous'
    ? CONFIG.TRAFFIC_SHAKEN_NERVOUS
    : lerp(CONFIG.TRAFFIC_SHAKEN_MIN, CONFIG.TRAFFIC_SHAKEN_MAX, Math.random());
  t.honkCd = 0.5;
}
