import { CONFIG } from '../../../models/constants';
import type { WaveEscalation } from '../../../models/escalation';
import type { Vehicle } from '../../../models/vehicle';
import { placeGroundY } from '../../game/place-support';
import { flyoverLevelCut } from '../../game/street-overpass-support';
import { VERT_GATE } from '../../traffic/scan-passes';
import type { PoliceContext } from '../model';
import type { StreetCop } from './street-cop';

const BOX_RANGE = 38;
const BOX_LATERAL = 6;

export const TACTIC_PERIOD = 0.2;

export function boxSpacing(player: Vehicle): number {
  const downhill = Math.max(0, -player.roadGrade);
  return Math.min(24, 9 + player.groundSpeed() * (0.35 + downhill));
}

export function crestClear(player: Vehicle, car: Vehicle, height = placeGroundY): boolean {
  if (!player.onPlaceRoad || !car.onPlaceRoad) return true;
  const steps = Math.ceil(player.pos.distanceTo(car.pos) / 4);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const y = height(player.pos.x + (car.pos.x - player.pos.x) * t, player.pos.y + (car.pos.y - player.pos.y) * t);
    if (y === null || y > player.roadY + (car.roadY - player.roadY) * t + 1.1) return false;
  }
  return true;
}

export class StreetContainment {
  front: StreetCop | undefined;
  private decisionT = 0;

  reset(): void {
    this.front?.trace?.cancel('cerco · reinício ou prioridade');
    this.front = undefined;
    this.decisionT = 0;
  }

  update(cops: readonly StreetCop[], ctx: PoliceContext, wave: WaveEscalation, dt: number): void {
    this.decisionT -= dt;
    const select = this.decisionT <= 0;
    if (select) this.decisionT = TACTIC_PERIOD;
    const previous = this.front;
    this.front = undefined;
    if (!select && !previous) return;
    const player = ctx.player;
    const limit = previous ? wave.boxHold : wave.boxTrigger;
    if (ctx.heat < CONFIG.ROADBLOCK_HEAT || ctx.onFoot || ctx.hidden || player.drifting || player.driftSpinT > 0 ||
      player.speed < -1 || player.groundSpeed() > limit) {
      if (select) for (const unit of cops) unit.trace?.decision('box', 'condição do alvo');
      previous?.trace?.cancel('cerco · condição do alvo');
      return;
    }

    const fx = Math.sin(player.angle), fz = Math.cos(player.angle);
    let rear = false, nearest = Infinity;
    for (const unit of cops) {
      const c = unit.car;
      unit.trace?.decision('box', 'outra manobra');
      if (unit.pitReady || unit.pitArmed || unit.coverExit >= 0 || unit.turnSide || unit.passing || unit.squeezing || unit.queueRecovery || unit.escapeT > 0 || unit.mode !== 'chase') continue;
      unit.trace?.decision('box', 'visão ou alinhamento');
      if (unit.seenAge !== 0 || !c.alive || c.stun > 0 || c.speed < -0.5 ||
        Math.abs(c.roadY - player.roadY) > VERT_GATE || flyoverLevelCut(c, player) ||
        Math.cos(c.angle - player.angle) < 0.7) continue;
      unit.trace?.decision('box', 'posição');
      const dx = c.pos.x - player.pos.x, dz = c.pos.y - player.pos.y;
      if (Math.abs(dx * fz - dz * fx) > BOX_LATERAL) continue;
      const along = dx * fx + dz * fz;
      if (along < -2 && along > -BOX_RANGE && unit.jamT < 0.3 && !unit.rearTime && !unit.reverseT &&
        crestClear(player, c)) rear = true;
      if ((!select && unit !== previous) || c.type === 'swat' ||
        along < (unit === previous ? 3 : boxSpacing(player)) || along > BOX_RANGE || !crestClear(player, c)) continue;
      if (unit !== previous && along >= nearest) continue;
      nearest = unit === previous ? -Infinity : along;
      this.front = unit;
    }
    this.front?.trace?.decision('box', rear ? 'frente' : 'sem retaguarda');
    if (!rear) this.front = undefined;
    if (previous && previous !== this.front) previous.trace?.cancel(rear ? 'cerco · posição' : 'cerco · sem retaguarda');
  }
}
