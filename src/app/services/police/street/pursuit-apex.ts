import type { CityService } from '../../city.service';
import type { StreetPath } from '../../traffic/street/lane-graph';
import type { StreetCop } from './street-cop';
import type { StreetWallSight } from './street-wall-sight';

export function apexOffset(sc: StreetCop, path: StreetPath, k: number, x: number, z: number, offset: number,
  walls: StreetWallSight, city: Pick<CityService, 'isOnRoad'>, solo = false): number {
  const c = sc.car;
  if (!offset || !c.onPlaceRoad || path.kind !== 'connector' || !sc.cornering || sc.queueRecovery) return offset;
  const radius = c.wheelbase / Math.tan(c.spec.steerMax);
  const spare = Math.max(0, 1 / Math.abs(sc.bend) - radius);
  const inside = offset * sc.bend < 0;
  const gain = inside ? Math.min(solo ? 4 : sc.support === 2 ? 4.4 : 3.6, 1 + spare * 0.55) : solo ? 2.5 : 1.6;
  const fx = path.fx[k]!, fz = path.fz[k]!;
  const pad = c.spec.wid / 2 + (solo ? 0.4 : 0.22);
  const end = Math.max(0, c.halfLen - pad);
  for (let shift = offset * gain; Math.abs(shift) > 0.08; shift *= 0.5) {
    const px = x - fz * shift, pz = z + fx * shift;
    if (walls.blocked(c, px + fx * end, pz + fz * end, pad) ||
        walls.blocked(c, px - fx * end, pz - fz * end, pad)) continue;
    if (walls.roadClear(c, px, pz, city, Math.ceil(Math.hypot(px - c.pos.x, pz - c.pos.y) / 1.5) || 1)) return shift;
  }
  return 0;
}
