import type { CopTrace } from './cop-trace';
import { CONFIG } from '../../../models/constants';
import type { WaveEscalation } from '../../../models/escalation';
import { clamp } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import type { GraphicsService } from '../../graphics.service';
import { flyoverLevelCut } from '../../game/street-overpass-support';
import type { AimPoint } from '../../traffic/car-step-motion';
import { crestClear } from './street-containment';
import { VERT_GATE } from '../../traffic/scan-passes';

export interface PitCop {
  readonly trace?: CopTrace;
  readonly car: Vehicle;
  pitCd: number;
  pitRoll: number;
  pitWind: number;
  pitArmed: boolean;
  warnT: number;
  warnHorn: boolean;
}

export const PIT_MIN_HEAT = CONFIG.UNLOCK.flanker;
export const PIT_WINDUP_S = 0.6;
export const PIT_TEAM_CD_S = 4;
export const PIT_CHANCE_MAX = 0.6;
const PIT_MIN_SPEED = 15;
const PIT_REACH_M = 2;
const PIT_LAT_PAD_M = 1;
const PIT_DIST_M = 12;
const PIT_APPROACH_M = 24;

export class StreetPit {
  pinT = 0;
  private spin = 0;
  private spinT = 0;
  private teamCd = 0;

  constructor(private readonly fx: Pick<GraphicsService, 'sparks' | 'addShake'>, private readonly roll: () => number = Math.random) {}

  reset(): void {
    this.pinT = 0;
    this.spin = 0;
    this.spinT = 0;
    this.teamCd = 0;
  }

  private stable(c: Vehicle, player: Vehicle): boolean {
    return !player.flatTires && !c.flatTires && !c.drifting && c.driftSpinT <= 0 &&
      Math.abs(c.steer) < 0.2 && Math.abs(player.steer) < 0.2 &&
      Math.abs(player.roadCurv) < 0.025 && Math.abs(c.roadCurv) < 0.025 && crestClear(player, c);
  }

  viable(cop: Vehicle, target: Vehicle): boolean {
    return target.mass < cop.mass * CONFIG.COP_PIT_MASS_MAX;
  }

  approach(cop: PitCop, player: Vehicle, heat: number, aim: AimPoint, side: number): number | undefined {
    const c = cop.car;
    if (heat < PIT_MIN_HEAT || player.speed <= PIT_MIN_SPEED || player.drifting || player.driftSpinT > 0)
      return cop.trace?.decision('pit', 'condição do alvo');
    if (cop.pitCd > 0 || c.stun > 0 || (!cop.pitArmed && this.teamCd > 0) || this.pinT > 0)
      return cop.trace?.decision('pit', 'intervalo ou atordoamento');
    if (Math.abs(c.roadY - player.roadY) > VERT_GATE || flyoverLevelCut(c, player))
      return cop.trace?.decision('pit', 'desnível');
    if (!this.viable(c, player)) return cop.trace?.decision('pit', 'massa do alvo');
    if (Math.cos(c.angle - player.angle) < 0.85) return cop.trace?.decision('pit', 'direção');
    const fx = Math.sin(player.angle), fz = Math.cos(player.angle);
    const dx = player.pos.x - c.pos.x, dz = player.pos.y - c.pos.y;
    const gap = dx * fx + dz * fz;
    if (gap < 1 || gap > PIT_APPROACH_M || Math.abs(dx * fz - dz * fx) > 5)
      return cop.trace?.decision('pit', 'posição');
    if (!this.stable(c, player)) return cop.trace?.decision('pit', 'estabilidade ou relevo');
    const overlap = player.halfLen + c.halfLen - 0.6;
    const desiredGap = overlap + (cop.pitArmed ? 0 : 0.3);
    const lateral = (player.spec.wid + c.spec.wid) * 0.5 + (cop.pitArmed ? -0.12 : 0.28);
    const lead = Math.max(5, player.speed * 0.45);
    aim.x = player.pos.x + fx * (lead - desiredGap) + fz * lateral * side;
    aim.z = player.pos.y + fz * (lead - desiredGap) - fx * lateral * side;
    return player.speed + clamp((gap - desiredGap) * 1.3, -3, 7);
  }

  tick(dt: number, player: Vehicle): void {
    if (this.pinT > 0) this.pinT -= dt;
    if (this.teamCd > 0) this.teamCd -= dt;
    if (this.spinT > 0) {
      player.angle += this.spin * Math.min(dt, this.spinT);
      this.spinT -= dt;
    }
  }

  step(cop: PitCop, dt: number, player: Vehicle, heat: number, esc: WaveEscalation, canAttempt = true): void {
    if (cop.pitCd > 0) cop.pitCd -= dt;
    if (cop.pitRoll > 0) cop.pitRoll -= dt;
    if (cop.pitWind > 0) cop.pitWind -= dt;
    if (!canAttempt) { cop.pitArmed = false; return; }
    const c = cop.car;
    const fx = Math.sin(player.angle), fz = Math.cos(player.angle);
    const dx = player.pos.x - c.pos.x, dz = player.pos.y - c.pos.y;
    const rel = dx * fx + dz * fz;
    const lat = dx * fz - dz * fx;
    const sideReach = (player.spec.wid + c.spec.wid) * 0.5;
    const inWindow = heat >= PIT_MIN_HEAT
      && rel > 0 && rel < player.halfLen + c.halfLen + PIT_REACH_M
      && Math.abs(lat) > sideReach * 0.45 && Math.abs(lat) < sideReach + PIT_LAT_PAD_M
      && Math.hypot(dx, dz) < PIT_DIST_M
      && player.speed > PIT_MIN_SPEED && c.speed > PIT_MIN_SPEED
      && Math.abs(c.speed - player.speed) < 9 && Math.cos(c.angle - player.angle) > 0.8
      && !player.drifting && player.driftSpinT <= 0 && Math.abs(c.roadY - player.roadY) <= VERT_GATE && !flyoverLevelCut(c, player)
      && c.stun <= 0 && cop.pitCd <= 0
      && this.viable(c, player) && this.stable(c, player);
    if (cop.pitArmed) {
      if (!inWindow || this.pinT > 0) { cop.pitArmed = false; return; }
      if (cop.pitWind > 0) return;
      cop.pitArmed = false;
      if (Math.abs(lat) > sideReach + 0.45 || rel > player.halfLen + c.halfLen + 0.65) return;
      this.fire(cop, player, lat, esc);
      return;
    }
    if (!inWindow || cop.pitRoll > 0 || this.pinT > 0 || this.teamCd > 0) return;
    cop.pitRoll = CONFIG.COP_PIT_ROLL_WINDOW;
    const chance = clamp(0.15 + (heat - PIT_MIN_HEAT) * 0.12 + esc.pitBonus, 0.1, PIT_CHANCE_MAX);
    if (this.roll() >= chance) return;
    this.teamCd = PIT_TEAM_CD_S;
    cop.pitArmed = true;
    cop.pitWind = PIT_WINDUP_S;
    cop.warnT = Math.max(cop.warnT, PIT_WINDUP_S + CONFIG.COP_WARN_TAIL);
    cop.warnHorn = true;
  }

  private fire(cop: PitCop, player: Vehicle, lat: number, esc: WaveEscalation): void {
    const c = cop.car;
    const rx = -Math.cos(player.angle), rz = Math.sin(player.angle);
    const side = lat >= 0 ? 1 : -1;
    const eff = clamp(1 - (player.mass / c.mass - 1) / (CONFIG.COP_PIT_MASS_MAX - 1), 0, 1);
    player.applyImpulse(-rx * side * CONFIG.COP_PIT_IMPULSE * eff, -rz * side * CONFIG.COP_PIT_IMPULSE * eff);
    const relV = Math.hypot(c.vel.x - player.vel.x, c.vel.y - player.vel.y);
    const yaw = Math.min(CONFIG.COP_PIT_YAW_MAX, CONFIG.COP_PIT_YAW_IMPULSE * (relV + CONFIG.COP_PIT_YAW_BASE));
    this.spin = -side * eff * yaw / CONFIG.COP_PIT_SPIN_TIME;
    this.spinT = CONFIG.COP_PIT_SPIN_TIME;
    this.pinT = CONFIG.COP_PIT_PIN_TIME * eff;
    this.teamCd = PIT_TEAM_CD_S;
    cop.pitCd = esc.pitCooldown;
    this.fx.sparks(player.pos.x, player.pos.y, 0xffffff, 12);
    this.fx.addShake(0.7);
  }
}
