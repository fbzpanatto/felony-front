import { CONFIG } from '../../../models/constants';
import type { WaveEscalation } from '../../../models/escalation';
import { flyoverLevelCut } from '../../game/street-overpass-support';
import { VERT_GATE } from '../../traffic/scan-passes';
import type { PoliceContext } from '../model';
import type { Watcher } from './street-sense';

const BOX_RANGE = 38;
const BOX_LATERAL = 6;

export class StreetContainment {
  front: Watcher | undefined;

  update(cops: readonly Watcher[], ctx: PoliceContext, wave: WaveEscalation): void {
    const previous = this.front;
    this.front = undefined;
    const player = ctx.player;
    const limit = previous ? wave.boxHold : wave.boxTrigger;
    if (ctx.heat < CONFIG.ROADBLOCK_HEAT || ctx.onFoot || ctx.hidden || player.drifting || player.driftSpinT > 0 ||
      player.speed < -1 || player.groundSpeed() > limit) return;

    const fx = Math.sin(player.angle), fz = Math.cos(player.angle);
    let rear = false, nearest = Infinity;
    for (const unit of cops) {
      const c = unit.car;
      if (unit.seenAge !== 0 || !c.alive || c.stun > 0 || c.speed < -0.5 ||
        Math.abs(c.roadY - player.roadY) > VERT_GATE || flyoverLevelCut(c, player) ||
        Math.cos(c.angle - player.angle) < 0.7) continue;
      const dx = c.pos.x - player.pos.x, dz = c.pos.y - player.pos.y;
      if (Math.abs(dx * fz - dz * fx) > BOX_LATERAL) continue;
      const along = dx * fx + dz * fz;
      if (along < -2 && along > -BOX_RANGE) rear = true;
      if (along < (unit === previous ? 3 : 9) || along > BOX_RANGE) continue;
      const rank = along - (unit.boxPull ?? 0);
      if (unit !== previous && rank >= nearest) continue;
      nearest = unit === previous ? -Infinity : rank;
      this.front = unit;
    }
    if (!rear) this.front = undefined;
  }
}
