import { turnSpeedFor } from '../../../models/drive-math';
import { clamp } from '../../../models/utils';
import { nearestOnPaths, type PathHit } from '../../traffic/street/lane-graph';
import { steeringLook } from '../../traffic/street/street-driver';
import type { PoliceContext } from '../model';
import { pressureSpeed, pursuitBrake } from './pursuit-driving';
import type { StreetCop } from './street-cop';
import { MIN_CURV } from './street-driving-limits';
import type { StreetNavigation } from './street-navigation';
import type { StreetPoliceDeps } from './street-police-deps';
import { TURNAROUND_SPEED } from './street-turnaround';
import type { StreetWallSight } from './street-wall-sight';

export class SoloContraflow {
  private readonly hit: PathHit = { path: 0, seg: 0, dist: 0, s: 0 };

  plan(sc: StreetCop, nav: StreetNavigation, ctx: PoliceContext, gap: number,
    walls: StreetWallSight, city: Pick<StreetPoliceDeps['city'], 'isOnRoad'>): boolean {
    const c = sc.car;
    if (sc.seenAge !== 0 || sc.mode !== 'chase' || !c.onPlaceRoad || c.onViaduct || c.stun > 0 || ctx.hidden || ctx.onFoot ||
        sc.queueRecovery || sc.passing || sc.squeezing || sc.rearTime > 0) return false;
    const { x, y: z } = c.pos;
    const dx = ctx.player.pos.x - x, dz = ctx.player.pos.y - z;
    const hx = Math.sin(c.angle), hz = Math.cos(c.angle);
    if (dx * hx + dz * hz < gap * 0.7 || !city.isOnRoad(x, z, 0) ||
        !nearestOnPaths(nav.graph, x, z, true, 12, 0, 0, this.hit, c.roadY)) return false;

    // Read the lane backwards without binding to its forward exits.
    const { path, seg, s, dist } = this.hit;
    const lane = nav.paths[path]!;
    const fx = lane.fx[seg]!, fz = lane.fz[seg]!;
    const ahead = -dx * fx - dz * fz;
    if (fx * hx + fz * hz > -0.8 || ahead < Math.max(8, gap * 0.7) || ahead > s) return false;
    const px = lane.xs[seg]! + fx * (s - lane.cum[seg]!);
    const pz = lane.zs[seg]! + fz * (s - lane.cum[seg]!);
    if (!walls.roadClear(c, px, pz, city, Math.max(1, Math.ceil(dist)))) return false;
    const look = Math.min(steeringLook(c), s);
    const side = (z - pz) * fx - (x - px) * fz;
    const offset = side - clamp(side, -look * 0.12, look * 0.12);
    let k = seg;
    while (k > 0 && lane.cum[k]! > s - look) k--;
    const along = s - look - lane.cum[k]!;
    const ax = lane.xs[k]! + lane.fx[k]! * along - lane.fz[k]! * offset;
    const az = lane.zs[k]! + lane.fz[k]! * along + lane.fx[k]! * offset;
    if (!walls.roadClear(c, ax, az, city, Math.ceil(look))) return false;

    const brake = 2 * pursuitBrake(c, sc.grip);
    const reaction = Math.max(0, c.speed) * 0.14;
    let limit = Math.min(nav.chaseCap(sc), Math.sqrt(TURNAROUND_SPEED ** 2 + brake * Math.max(0, s - reaction)));
    for (let i = seg; i >= 0; i--) {
      const distance = Math.max(0, s - lane.cum[i + 1]! - reaction);
      if (distance * brake >= limit * limit) break;
      const curve = nav.field.pursuitCurvature(lane, i);
      if (curve <= MIN_CURV) continue;
      const speed = turnSpeedFor(1 / curve, c.spec.maxLateralG * sc.grip);
      limit = Math.min(limit, Math.sqrt(speed * speed + brake * distance));
    }
    nav.aim.x = ax;
    nav.aim.z = az;
    sc.want = pressureSpeed(c, ctx.player, gap, sc.grip, limit);
    return true;
  }
}
