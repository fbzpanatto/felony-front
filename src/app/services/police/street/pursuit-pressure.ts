import { straightExit } from './pursuit-flank';
import { likelyExit } from './pursuit-junction';
import { CONFIG } from '../../../models/constants';
import type { StreetCop } from './street-cop';
import type { StreetNavigation } from './street-navigation';
import type { StreetSense } from './street-sense';

function routeSeconds(sc: StreetCop, nav: StreetNavigation, speed: number): number {
  const { field, paths } = nav;
  if (sc.path === field.target && field.targetS >= sc.s) return (field.targetS - sc.s) / speed;
  return (paths[sc.path]!.length - sc.s + field.targetS) / speed + (field.cost[sc.next] ?? Infinity);
}

export function canEngage(sc: StreetCop, nav: StreetNavigation, sense: StreetSense): boolean {
  const c = sc.car;
  if (!c.alive || c.parked) return false;
  const distance = c.pos.distanceTo(sense.anchor);
  if (distance > CONFIG.COP_SPAWN_AHEAD_FAR) return false;
  if (sc.pitArmed || sc.boxing) return true;
  if (sc.queueRecovery || sc.jamT > 0.6 || c.stun > 0 || sc.mode === 'reverse') return false;
  const dx = sense.anchor.x - c.pos.x, dz = sense.anchor.y - c.pos.y;
  const closing = (c.vel.x - sense.observedVelocity.x) * dx + (c.vel.y - sense.observedVelocity.y) * dz;
  if (sc.direct && sc.seenAge === 0) return distance < 55 || closing > distance * 2;
  const { field } = nav;
  if (!field.valid || field.pending || !sc.onRail) return closing >= 0 || distance < 65;
  const speed = Math.max(6, Math.min(nav.chaseCap(sc), Math.max(0, c.speed) + 10));
  const eta = routeSeconds(sc, nav, speed);
  return eta < 6 && (closing >= 0 || distance < 65 || sc.turnSide !== 0);
}

export function needsBackup(list: readonly StreetCop[], nav: StreetNavigation, sense: StreetSense, heat: number): boolean {
  let engaged = false, nearby = 0;
  for (const sc of list) {
    if (sc.car.alive && !sc.car.parked && sc.mode === 'chase' && sc.jamT < 0.6 && !sc.queueRecovery &&
        sc.car.pos.distanceToSquared(sense.anchor) < CONFIG.COP_SPAWN_AHEAD_FAR ** 2) nearby++;
    engaged ||= canEngage(sc, nav, sense);
    if (engaged && nearby >= 2) return false;
  }
  return !engaged || (heat >= 5 && nav.field.valid && list.length >= CONFIG.MAX_POLICE);
}

export function remoteBackup(list: readonly StreetCop[], nav: StreetNavigation, sense: StreetSense): StreetCop | undefined {
  let worst: StreetCop | undefined;
  let longest = 18;
  const velocity = sense.observedVelocity;
  const speed = velocity.length();
  for (const sc of list) {
    const c = sc.car;
    if (!c.alive || c.parked || sc.borrowed || sc.mode !== 'chase') continue;
    const distance = c.pos.distanceTo(sense.anchor);
    if (distance < 65 && c.speed > 4 && c.stun <= 0 && sc.jamT < 0.6 && !sc.queueRecovery &&
        (sc.direct || sc.onRail && routeSeconds(sc, nav, nav.chaseCap(sc)) < 6)) return;
    if (sc.direct || sc.seenAge < 8 || sc === nav.flank.unit ||
      sc === nav.searchSplit?.unit || sc.pitReady || sc.pitArmed || sc.boxing || sc.turnSide || !sc.onRail) continue;
    if (distance <= CONFIG.DESPAWN * 1.5 || sc.support || sc.coverExit >= 0 || sc.passing || sc.squeezing ||
        sc.queueRecovery || sc.rearTime || sc.escapeT || sc.reverseT > 0) continue;
    const dx = c.pos.x - sense.anchor.x, dz = c.pos.y - sense.anchor.y;
    const ahead = dx * velocity.x + dz * velocity.y;
    if (speed > 0 && c.speed > 4 && ahead > distance * speed * 0.8 &&
      distance < (speed + nav.chaseCap(sc)) * 14) continue;
    const closing = ((velocity.x - c.vel.x) * dx + (velocity.y - c.vel.y) * dz) / distance;
    if (closing > 0 && distance / closing < 14) continue;
    const cap = nav.chaseCap(sc);
    const departing = Math.max(0, -ahead / distance);
    const eta = Math.max(routeSeconds(sc, nav, cap), (distance - 65) / Math.max(1, cap - departing));
    if (!(eta > longest)) continue;
    longest = eta;
    worst = sc;
  }
  return worst;
}

export function backupApproach(nav: StreetNavigation, sense: StreetSense, range: number): {
  x: number; z: number; y: number; fx: number; fz: number;
} | undefined {
  const { field, paths } = nav;
  if (!field.valid || field.pending || field.target !== nav.interceptPath || sense.anchorAge > 0) return;
  let lane = paths[field.target]!;
  let at = field.targetS + range - Math.min(32, sense.observedVelocity.length() * 0.7);
  for (let depth = 0; depth < 8 && at >= lane.length; depth++) {
    const next = depth ? straightExit(paths, lane) : likelyExit(paths, lane, sense, field.targetS);
    if (next < 0) return;
    at -= lane.length;
    lane = paths[next]!;
    if (lane.kind === 'uturn' || lane.ring) return;
  }
  if (lane.kind !== 'lane' || at < 8 || at > lane.length - 8) return;
  let k = 0;
  while (k + 1 < lane.fx.length && lane.cum[k + 1]! < at) k++;
  const ds = at - lane.cum[k]!, fx = lane.fx[k]!, fz = lane.fz[k]!;
  const y = lane.ys[k]! + (lane.ys[k + 1]! - lane.ys[k]!) * ds / (lane.cum[k + 1]! - lane.cum[k]!);
  return { x: lane.xs[k]! + ds * fx, z: lane.zs[k]! + ds * fz, y, fx, fz };
}

export function approachSeconds(nav: StreetNavigation, id: number, s: number, speed: number): number {
  const { field, paths } = nav;
  if (!field.valid || field.pending) return Infinity;
  if (id === field.target && s <= field.targetS) return (field.targetS - s) / speed;
  const lane = paths[id]!;
  const next = field.next(id);
  if (next < 0) return Infinity;
  return (lane.length - s + field.targetS) / speed + field.cost[next]!;
}
