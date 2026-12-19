import { flyoverLevelCut } from '../../game/street-overpass-support';
import { VERT_GATE } from '../../traffic/scan-passes';
import { clamp } from '../../../models/utils';
import type { StreetCop } from './street-cop';
import { OVERTAKE_RATE } from './solo-pass';

export function delayed(sc: StreetCop, jamSeconds = 0.3): boolean {
  const c = sc.car;
  return c.stun > 0 || sc.queueRecovery || sc.jamT > jamSeconds ||
    (c.impactSliding || c.traumaTimer > 0) && c.speed < 12;
}

export function canTakeOver(sc: StreetCop, lead: StreetCop): boolean {
  const c = sc.car, o = lead.car;
  if (sc.mode !== 'chase' || !c.alive || c.parked || sc.turnSide || sc.rearYield || sc.boxing || sc.coverExit >= 0 ||
      sc.pitReady || sc.pitArmed || delayed(sc) || c.speed < o.speed + 3 || Math.abs(c.roadY - o.roadY) > VERT_GATE ||
      Math.cos(c.angle - o.angle) < 0.8 || flyoverLevelCut(c, o)) return false;
  const x = o.pos.x - c.pos.x, z = o.pos.y - c.pos.y;
  const fx = Math.sin(c.angle), fz = Math.cos(c.angle);
  const ahead = x * fx + z * fz;
  return ahead > 0 && ahead < Math.max(24, c.speed * 1.4) && Math.abs(x * fz - z * fx) < c.spec.wid + o.spec.wid;
}

function priority(sc: StreetCop): number {
  if (sc.turnSide || sc.boxing || sc.pitArmed || sc.pitReady || sc.threePoint.active) return 0;
  if (sc.passing || sc.squeezing) return 1;
  if (sc.support === 1) return 2;
  return sc.close ? 3 : 4;
}

export function yieldsTo(sc: StreetCop, other: StreetCop, ahead: number): boolean {
  if (other.mode !== 'chase' || delayed(other)) return false;
  const own = priority(sc), peer = priority(other);
  if (own !== peer) return peer < own;
  if (own === 1 && sc.passSince !== other.passSince) return other.passSince < sc.passSince;
  return Math.abs(ahead) > 0.5 ? ahead > 0 : other.slot < sc.slot;
}

// Expand the occupied interval only while both cars can reach the same section.
export function reservedShift(sc: StreetCop, other: StreetCop, ahead: number, along: number,
                              lx: number, lz: number): number {
  const c = sc.car, o = other.car;
  if ((!other.passing && !other.squeezing && other.support !== 1 && !other.pitReady && !other.boxing) ||
      !yieldsTo(sc, other, ahead) || flyoverLevelCut(c, o) || Math.cos(c.angle - o.angle) < 0.75) return 0;
  const reach = c.halfLen + o.halfLen + 0.5;
  const closing = c.speed - along;
  if (Math.abs(ahead) > reach && (ahead * closing <= 0 || Math.abs(ahead) > reach + Math.abs(closing))) return 0;
  const dx = other.aimX - o.pos.x, dz = other.aimZ - o.pos.y;
  const forward = dx * Math.sin(o.angle) + dz * Math.cos(o.angle);
  if (forward < 1) return 0;
  const shift = (dx * lx + dz * lz) * Math.min(1, Math.max(0, along) / forward);
  return clamp(shift, -OVERTAKE_RATE, OVERTAKE_RATE);
}
