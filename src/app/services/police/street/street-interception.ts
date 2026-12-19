import { CONFIG } from '../../../models/constants';
import type { Vehicle } from '../../../models/vehicle';
import { flyoverLevelCut } from '../../game/street-overpass-support';
import type { AimPoint } from '../../traffic/car-step-motion';
import { VERT_GATE } from '../../traffic/scan-passes';
import type { PoliceContext } from '../model';
import { crestClear, TACTIC_PERIOD } from './street-containment';
import type { StreetCop } from './street-cop';
import { isHeadOn } from './street-head-on';

type Maneuver = 'brake' | 'rhino';

export class StreetInterception {
  unit?: StreetCop;
  private maneuver?: Maneuver;
  private cooldown = 0;
  private scan = 0;
  private elapsed = 0;
  private heading = 0;
  private locked = false;

  reset(): void {
    this.unit = this.maneuver = undefined;
    this.elapsed = this.scan = this.cooldown = 0;
    this.locked = false;
  }

  cancel(reason = 'reinício'): void {
    if (!this.unit) return;
    this.unit.trace?.cancel('interceptação · ' + reason);
    this.reset();
    this.cooldown = 6;
  }

  update(dt: number, list: readonly StreetCop[], ctx: PoliceContext, busy: boolean): void {
    this.cooldown -= dt;
    this.scan -= dt;
    const p = ctx.player;
    if (busy || ctx.hidden || ctx.onFoot || ctx.heat < CONFIG.ROADBLOCK_HEAT || p.drifting ||
      p.driftSpinT > 0 || p.flatTires || p.speed < 12 || !p.alive || Math.abs(p.steer) > 0.15 || Math.abs(p.roadCurv) > 0.025) return this.cancel(busy ? 'outra tática' : 'condição do alvo');
    if (this.unit) {
      this.elapsed += dt;
      if (this.elapsed > (this.maneuver === 'brake' ? 1.05 : 1.9)) this.cancel('tempo');
      else if (this.candidate(this.unit, ctx) !== this.maneuver) this.cancel('posição ou manobra');
      return;
    }
    if (this.cooldown > 0 || this.scan > 0) return;
    this.scan = TACTIC_PERIOD;
    for (const sc of list) {
      const kind = this.candidate(sc, ctx);
      if (!kind) continue;
      sc.trace?.decision('intercept', kind);
      this.unit = sc;
      this.maneuver = kind;
      this.heading = sc.car.angle;
      sc.warnHorn = true;
      sc.warnT = Math.max(sc.warnT, 0.95);
      sc.wallScan = 0;
      return;
    }
  }

  private candidate(sc: StreetCop, ctx: PoliceContext): Maneuver | undefined {
    const c = sc.car, p = ctx.player;
    if (sc.seenAge !== 0) return sc.trace?.decision('intercept', 'sem visão');
    if (!c.alive || sc.mode !== 'chase' || sc.borrowed || sc.turnSide || sc.cornering || c.flatTires ||
      sc.escapeT > 0 || sc.queueRecovery || sc.passing || sc.squeezing || sc.boxing || sc.pitArmed || sc.pitReady ||
      sc.reverseT > 0 || sc.coverExit >= 0) return sc.trace?.decision('intercept', 'outra manobra');
    if (c.stun > 0 || c.speed < 7 || c.drifting || c.driftSpinT > 0 || Math.abs(c.steer) > 0.15 || Math.abs(c.roadCurv) > 0.025 ||
      Math.abs(c.roadY - p.roadY) > VERT_GATE || flyoverLevelCut(c, p)) return sc.trace?.decision('intercept', 'estabilidade ou desnível');
    const fx = Math.sin(p.angle), fz = Math.cos(p.angle);
    const dx = c.pos.x - p.pos.x, dz = c.pos.y - p.pos.y;
    const gap = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
    const dot = Math.cos(c.angle - p.angle);
    if (gap <= c.halfLen + p.halfLen + 1) return sc.trace?.decision('intercept', 'posição frontal');
    if (!crestClear(p, c)) return sc.trace?.decision('intercept', 'relevo');
    if (c.type === 'swat') {
      if (ctx.heat < CONFIG.UNLOCK.swat || dot > -0.93 || !isHeadOn(c, p) || side > 6) return sc.trace?.decision('intercept', 'alinhamento frontal');
      const eta = gap / (c.speed + p.speed);
      if (this.unit !== sc && (eta < 1.05 || eta > 1.9 || gap > 65)) return sc.trace?.decision('intercept', 'tempo de chegada');
      return 'rhino';
    }
    if (dot < 0.97 || side > Math.min(c.spec.wid, p.spec.wid) * 0.8 ||
      gap > 8 + p.speed * 0.85 || c.speed > p.speed + 3) return sc.trace?.decision('intercept', 'alinhamento ou velocidade');
    if (this.unit !== sc && (gap < 10 || p.speed - c.speed > 7)) return sc.trace?.decision('intercept', 'distância ou velocidade');
    return 'brake';
  }

  plan(sc: StreetCop, p: Vehicle, aim: AimPoint): void {
    const c = sc.car;
    if (this.maneuver === 'rhino') {
      if (!this.locked) {
        const lead = Math.min(1, c.pos.distanceTo(p.pos) / (p.speed + c.speed));
        this.heading = Math.atan2(p.pos.x + p.vel.x * lead - c.pos.x, p.pos.y + p.vel.y * lead - c.pos.y);
        this.locked = this.elapsed >= 0.45;
      }
    } else if (this.elapsed > 0.55) {
      sc.want = Math.min(sc.want, Math.max(6, p.speed - 8));
    }
    const look = Math.max(8, c.speed * 0.6);
    aim.x = c.pos.x + Math.sin(this.heading) * look;
    aim.z = c.pos.y + Math.cos(this.heading) * look;
  }
}
