import { CONFIG } from '../../../models/constants';
import type { Vehicle } from '../../../models/vehicle';

export function inSpawnCone(x: number, z: number, px: number, pz: number, hx: number, hz: number): boolean {
  const dx = x - px, dz = z - pz;
  const d = Math.hypot(dx, dz);
  return d > 0 && (dx * hx + dz * hz) / d > CONFIG.COP_SPAWN_AHEAD_COS;
}

export function isHeadOn(cop: Vehicle, player: Vehicle): boolean {
  const dx = cop.pos.x - player.pos.x, dz = cop.pos.y - player.pos.y;
  const d = Math.hypot(dx, dz);
  if (d < 1e-3 || d > CONFIG.COP_HEADON_RANGE) return false;
  const ux = dx / d, uz = dz / d;
  if (ux * Math.sin(player.angle) + uz * Math.cos(player.angle) < CONFIG.COP_HEADON_AHEAD_COS) return false;
  if (-(ux * Math.sin(cop.angle) + uz * Math.cos(cop.angle)) < CONFIG.COP_HEADON_FACING_COS) return false;
  return -((cop.vel.x - player.vel.x) * ux + (cop.vel.y - player.vel.y) * uz) > CONFIG.COP_HEADON_CLOSING;
}
