import { CONFIG } from '../../../models/constants';
import { clamp } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import type { AimPoint } from '../../traffic/car-step-motion';
import { flyoverLevelCut } from '../../game/street-overpass-support';
import { VERT_GATE } from '../../traffic/scan-passes';
import type { PoliceContext } from '../model';
import { TACTIC_PERIOD } from './street-containment';
import type { StreetCop } from './street-cop';

export class StreetTeam {
  private readonly rear: StreetCop[] = [];
  private timer = 0;

  update(list: readonly StreetCop[], ctx: PoliceContext, dt: number, busy: boolean): void {
    const p = ctx.player;
    this.timer -= dt;
    if (busy || list.length < 2 || ctx.heat < 1 || ctx.onFoot || ctx.hidden || p.speed < -1 ||
      p.speed > 13 || p.drifting || p.driftSpinT > 0 || Math.abs(p.roadCurv) > 0.025 || Math.abs(p.steer) > 0.2) {
      this.timer = 0;
      for (const sc of list) sc.support = sc.wing = sc.reactionT = 0;
      return;
    }
    if (this.timer > 0) return;
    this.timer = TACTIC_PERIOD;
    const fx = Math.sin(p.angle), fz = Math.cos(p.angle);
    const rear = this.rear;
    rear.length = 0;
    for (const sc of list) {
      const c = sc.car, dx = p.pos.x - c.pos.x, dz = p.pos.y - c.pos.y;
      const gap = dx * fx + dz * fz;
      const prior = sc.support;
      if (!prior) sc.reactionT = 0;
      sc.support = sc.wing = 0;
      if (sc.seenAge !== 0 || sc.mode !== 'chase' || !c.alive || sc.turnSide || sc.escapeT > 0 ||
        sc.queueRecovery || sc.pitArmed || c.stun > 0 || gap < 1 || gap > 65 ||
        Math.abs(dx * fz - dz * fx) > 8 || Math.cos(c.angle - p.angle) < 0.7 ||
        Math.abs(c.roadY - p.roadY) > VERT_GATE || flyoverLevelCut(c, p)) continue;
      sc.rankD = gap - (prior === 1 ? 7 : prior === 2 ? 2 : 0);
      rear.push(sc);
    }
    if (rear.length < 2) return;
    rear.sort(byDistance);
    const second = rear[1]!.car;
    const side = (second.pos.x - p.pos.x) * fz - (second.pos.y - p.pos.y) * fx >= 0 ? 1 : -1;
    for (let i = 0; i < rear.length; i++) {
      const sc = rear[i]!;
      sc.support = i + 1;
      if (i === 1 || i === 2) sc.wing = i === 1 ? side : -side;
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

export function flankAim(sc: StreetCop, player: Vehicle, aim: AimPoint): boolean {
  const c = sc.car;
  if (!sc.wing || !sc.direct || sc.seenAge !== 0 || sc.grassPursuit || sc.passing || sc.squeezing ||
    sc.queueRecovery || sc.pitReady || sc.boxing || sc.turnSide || sc.escapeT > 0 || c.onViaduct || c.stun > 0) return false;
  const fx = Math.sin(player.angle), fz = Math.cos(player.angle);
  const dx = player.pos.x - c.pos.x, dz = player.pos.y - c.pos.y;
  const look = Math.min(11, dx * fx + dz * fz);
  if (look <= 1) return false;
  const shift = CONFIG.COP_TRAIL_SPREAD * sc.wing + dx * fz - dz * fx;
  aim.x = c.pos.x + look * fx + shift * fz;
  aim.z = c.pos.y + look * fz - shift * fx;
  return true;
}
