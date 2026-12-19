import { CONFIG } from '../../../models/constants';
import { clamp } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import type { AimPoint } from '../../traffic/car-step-motion';
import type { StreetNavigation } from './street-navigation';
import { flyoverLevelCut } from '../../game/street-overpass-support';
import { VERT_GATE } from '../../traffic/scan-passes';
import type { PoliceContext } from '../model';
import { TACTIC_PERIOD } from './street-containment';
import { delayed } from './pursuit-priority';
import type { StreetCop } from './street-cop';

const COVER_MEMORY_S = 2.5;

export class StreetTeam {
  private readonly rear: StreetCop[] = [];
  private timer = 0;
  private coverTime = 0;
  private replanTime = 0;

  update(list: readonly StreetCop[], ctx: PoliceContext, dt: number, busy: boolean, interceptor?: StreetCop, nav?: StreetNavigation): void {
    const p = ctx.player;
    this.timer -= dt;
    if (busy || list.length < 2 || ctx.heat < 1 || ctx.onFoot || ctx.hidden || p.speed < -1 ||
      p.driftSpinT > 0 || (!p.onPlaceRoad && ((p.speed > 13 && ctx.heat < 5) || p.drifting || Math.abs(p.roadCurv) > 0.025 || Math.abs(p.steer) > 0.2))) {
      this.timer = this.coverTime = this.replanTime = 0;
      for (const sc of list) {
        sc.support = sc.wing = sc.reactionT = 0;
        sc.coverExit = -1;
      }
      return;
    }
    const cover = list.find(sc => sc.support === 3);
    // Keep the assignment, never the old steering target, during a short route change.
    this.replanTime = cover && cover.coverExit >= 0 ? 1.2 : Math.max(0, this.replanTime - dt);
    if (nav?.field.pending && cover?.car.onPlaceRoad) this.replanTime = Math.max(this.replanTime, TACTIC_PERIOD);
    this.coverTime = cover && this.replanTime > 0 ? this.coverTime + dt : 0;
    if (this.timer > 0 && !list.some(sc => sc.support === 1 && (sc.mode !== 'chase' || !sc.car.alive || delayed(sc, 0.5)))) return;
    const holding = cover && this.replanTime > 0 && this.coverTime < 7 && cover !== interceptor &&
      cover.seenAge <= COVER_MEMORY_S && cover.mode === 'chase' && !cover.turnSide && !cover.pitArmed &&
      !cover.boxing && !delayed(cover);
    this.timer = TACTIC_PERIOD;
    const heading = p.drifting ? Math.atan2(p.vel.x, p.vel.y) : p.angle;
    const fx = Math.sin(heading), fz = Math.cos(heading);
    const rear = this.rear;
    rear.length = 0;
    let reserve: StreetCop | undefined, nearest = 90;
    for (const sc of list) {
      if (holding && sc === cover) continue;
      const c = sc.car, dx = p.pos.x - c.pos.x, dz = p.pos.y - c.pos.y;
      const gap = dx * fx + dz * fz;
      const prior = sc.support;
      if (!prior) sc.reactionT = 0;
      sc.support = sc.wing = 0;
      if (sc === interceptor || delayed(sc, 0.5) || sc.pitReady || sc.boxing || sc.pitArmed ||
        sc.seenAge !== 0 || sc.mode !== 'chase' || !c.alive || c.parked || sc.turnSide || sc.escapeT > 0 || gap < 1 ||
        Math.abs(dx * fz - dz * fx) > 8 || Math.cos(c.angle - heading) < 0.7 ||
        Math.abs(c.roadY - p.roadY) > VERT_GATE || flyoverLevelCut(c, p)) continue;
      if (gap > 65) {
        if (ctx.heat >= 5 && !holding && gap < nearest && c.onPlaceRoad && sc.onRail && !sc.passing && !sc.squeezing &&
            !sc.rearTime && sc.reverseT <= 0 && !sc.pitReady && !sc.boxing && sc.jamT < 0.3) {
          nearest = gap;
          reserve = sc;
        }
        continue;
      }
      sc.rankD = gap - (prior === 1 ? 7 : prior === 2 ? 2 : 0);
      rear.push(sc);
    }
    if (rear.length < 2) return;
    rear.sort(byDistance);
    if (rear.length === 2 && reserve && nav?.field.valid && !nav.field.pending && nav.interceptPath >= 0 &&
        coverageExit(reserve, nav) >= 0) rear.push(reserve);
    const second = rear[1]!.car;
    const third = ctx.heat >= 5 ? rear[2]?.car : undefined;
    const lateral = (second.pos.x - (third ?? p).pos.x) * fz - (second.pos.y - (third ?? p).pos.y) * fx;
    const side = p.onPlaceRoad && !p.drifting && Math.abs(p.steer) > 0.1 ? Math.sign(p.steer) : lateral >= 0 ? 1 : -1;
    for (let i = 0; i < rear.length; i++) {
      const sc = rear[i]!;
      sc.support = holding && i >= 2 ? i + 2 : i + 1;
      if (sc.support === 2 || sc.support === 3) sc.wing = sc.support === 2 ? side : -side;
    }
  }
}

function byDistance(a: StreetCop, b: StreetCop): number {
  return a.rankD - b.rankD;
}

export function teamSpeed(sc: StreetCop, distance: number, speed: number, cap: number, dt: number): number {
  const rank = sc.support;
  const hold = rank === 1 ? 6 : rank === 2 ? 4 : 12 + (rank - 3) * 9;
  const gap = sc.close ? hold : Math.max(hold, CONFIG.COP_CLOSE_M + 3);
  const error = distance - gap;
  if (speed < 0.4 && error < 0.6 && sc.car.speed < 0.6) {
    sc.reactionT = Math.min(0.65, (rank - 1) * (0.09 + sc.trailRate * 0.15));
    return 0;
  }
  sc.reactionT = Math.max(0, sc.reactionT - dt);
  if (sc.reactionT && error < 5 && sc.car.speed < 0.6) return 0;
  return clamp(speed + error * 0.8, 0, cap);
}

export function canOverlap(sc: StreetCop, player: Vehicle): boolean {
  return sc.support === 2 && sc.close && player.speed > 14 && Math.abs(player.steer) < 0.08 &&
    !player.drifting && Math.abs(player.roadCurv) < 0.012 && Math.cos(sc.car.angle - player.angle) > 0.96;
}

export function coverTurn(sc: StreetCop, nav: StreetNavigation): boolean {
  const continuing = sc.coverExit >= 0;
  sc.coverExit = -1;
  if (sc.support !== 3 || !sc.car.onPlaceRoad || (!sc.onRail && !sc.trackingRoad) ||
    sc.mode !== 'chase' || sc.seenAge > COVER_MEMORY_S || sc.turnSide || delayed(sc) || sc.passing ||
    sc.squeezing || sc.pitReady || sc.pitArmed || sc.boxing || sc.escapeT ||
    nav.flank.unit === sc || !nav.field.valid || nav.interceptPath < 0) return false;
  const path = nav.paths[sc.path]!;
  const bend = path.kind === 'connector' ? path : nav.paths[sc.next];
  const exit = coverageExit(sc, nav);
  if (exit >= 0) sc.coverExit = exit;
  else if (continuing && bend?.kind === 'connector' && !bend.ring && bend.succ.length === 1 &&
    (path === bend || path.length - sc.s < 12 && path.succ.includes(bend.id))) {
    // Finish the committed bend while the next route is being resolved.
    sc.coverExit = bend.succ[0]!;
  } else {
    sc.trace?.decision('cover', 'saída fora da rota ou distante');
    return false;
  }
  sc.trace?.decision('cover', 'saída confirmada');
  sc.onRail = true;
  sc.trackingRoad = false;
  return true;
}

function coverageExit(sc: StreetCop, nav: StreetNavigation): number {
  if (nav.interceptPath !== nav.field.target) return -1;
  const target = nav.paths[nav.field.target]!;
  const exit = target.kind === 'connector' ? target.succ[0] : target.id;
  if (exit === undefined || target.ring || target.kind === 'uturn') return -1;
  let path = nav.paths[sc.path]!, distance = -sc.s;
  if (path.id === exit) return -1;
  for (let depth = 0; path.id !== target.id; depth++) {
    distance += path.length;
    if (depth >= 8 || distance > 90 || path.ring || path.kind === 'uturn') return -1;
    const next = depth === 0 ? sc.next : nav.field.next(path.id);
    if (next < 0 || !path.succ.includes(next)) return -1;
    path = nav.paths[next]!;
  }
  return exit;
}

export function flankAim(sc: StreetCop, player: Vehicle, aim: AimPoint, nav: StreetNavigation): boolean {
  const c = sc.car;
  if (!sc.wing || !sc.direct || sc.seenAge !== 0 || sc.grassPursuit || sc.passing || sc.squeezing ||
    sc.queueRecovery || sc.pitReady || sc.boxing || sc.turnSide || sc.escapeT > 0 || c.onViaduct || c.stun > 0) return false;
  if (c.onPlaceRoad && sc.support === 3 && (sc.path !== nav.field.target ||
    nav.paths[sc.path]!.kind !== 'lane' || nav.paths[sc.path]!.length - sc.s < 6)) return false;
  const heading = player.drifting ? Math.atan2(player.vel.x, player.vel.y) : player.angle;
  const fx = Math.sin(heading), fz = Math.cos(heading);
  const dx = player.pos.x - c.pos.x, dz = player.pos.y - c.pos.y;
  const overlap = canOverlap(sc, player);
  const look = Math.min(c.onPlaceRoad ? Math.max(11, c.speed * 0.8) : 11, dx * fx + dz * fz + (overlap ? c.halfLen : 0));
  if (look <= 1) return false;
  const shift = CONFIG.COP_TRAIL_SPREAD * sc.wing + dx * fz - dz * fx;
  aim.x = c.pos.x + look * fx + shift * fz;
  aim.z = c.pos.y + look * fz - shift * fx;
  return true;
}
