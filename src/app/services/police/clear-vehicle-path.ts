import type { Vehicle } from '../../models/vehicle';
import { clamp } from '../../models/utils';
import { VERT_GATE } from '../traffic/scan-passes';

export function clearVehiclePath(c: Vehicle, neighbors: readonly Vehicle[], x1: number, z1: number, ignorePlayer: boolean): boolean {
  const sx = x1 - c.pos.x, sz = z1 - c.pos.y;
  const len = Math.hypot(sx, sz);
  if (len < 0.5) return true;
  const ux = sx / len, uz = sz / len;
  const duration = len / Math.max(Math.abs(c.speed), 5);
  for (const o of neighbors) {
    if (o === c || (ignorePlayer && o.role === 'player') || !o.alive || Math.abs(o.roadY - c.roadY) > VERT_GATE) continue;
    const dx = o.pos.x - c.pos.x, dz = o.pos.y - c.pos.y;
    const dvx = o.vel.x * duration - sx, dvz = o.vel.y * duration - sz;
    const along0 = dx * ux + dz * uz;
    const alongDelta = dvx * ux + dvz * uz;
    const radius = c.halfLen + o.halfLen + 0.3;
    if (Math.min(along0, along0 + alongDelta) > radius || Math.max(along0, along0 + alongDelta) < -radius) continue;
    const dot = Math.abs(Math.sin(o.angle) * ux + Math.cos(o.angle) * uz);
    const width = c.spec.wid * 0.5 + o.spec.wid * 0.5 * dot
      + o.halfLen * Math.sqrt(Math.max(0, 1 - dot * dot)) + 0.3;
    const a = along0 / radius, b = (dx * uz - dz * ux) / width;
    const da = alongDelta / radius, db = (dvx * uz - dvz * ux) / width;
    const t = clamp(-(a * da + b * db) / (da * da + db * db || 1), 0, 1);
    const along = a + da * t, lateral = b + db * t;
    if (along * along + lateral * lateral < 1) return false;
  }
  return true;
}
