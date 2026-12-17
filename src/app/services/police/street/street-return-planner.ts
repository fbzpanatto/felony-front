import { CONFIG } from '../../../models/constants';
import { DRIVE_SIDE } from '../../../models/road-profile';
import type { Vehicle } from '../../../models/vehicle';
import { VERT_GATE } from '../../traffic/scan-passes';
import type { PoliceContext } from '../model';
import type { StreetContainment } from './street-containment';
import type { StreetCop } from './street-cop';
import { DIRECT_EXIT } from './street-driving-limits';
import type { StreetSense } from './street-sense';
import { type StreetTurnaround, TURNAROUND_SCAN_M } from './street-turnaround';
import type { StreetWallSight } from './street-wall-sight';

const REAR_REPORT_S = 1.2;
const REAR_YIELD_S = 2.6;
export const REAR_TURN_SPEED = 14;
const TURNAROUND_SCAN_S = 0.18;

export class StreetReturnPlanner {
  constructor(
    private readonly turnaround: StreetTurnaround,
    private readonly sense: StreetSense,
    private readonly containment: StreetContainment,
    private readonly walls: StreetWallSight,
    private readonly neighbors: Vehicle[],
  ) {}

  trackRearContact(sc: StreetCop, dt: number, ctx: PoliceContext): void {
    const previousRearTime = sc.rearTime;
    const wasRear = previousRearTime > 0;
    const c = sc.car, sense = this.sense, seen = sc.seenAge === 0;
    sc.rearTime = 0;
    sc.rearYield = false;
    if (sc.mode !== 'chase' || ctx.hidden || ctx.onFoot || this.containment.front === sc || sc.escapeT > 0 || sc.queueRecovery ||
      (!seen && sense.anchorAge > (wasRear ? CONFIG.COP_MEMORY : REAR_REPORT_S)) ||
      (!seen && sense.observedY !== undefined && Math.abs(c.roadY - sense.observedY) > VERT_GATE)) return;
    const target = seen ? ctx.player.pos : sense.anchor;
    const dx = target.x - c.pos.x, dz = target.y - c.pos.y;
    const dist = Math.hypot(dx, dz);
    const fx = Math.sin(c.angle), fz = Math.cos(c.angle);
    if (dist > (wasRear ? DIRECT_EXIT : CONFIG.COP_PATROL_DETECT) || dx * fx + dz * fz >= -Math.max(3, 0.4 * dist)) return;
    sc.rearTime = previousRearTime + dt;
    const velocity = seen ? ctx.player.vel : sense.observedVelocity;
    const speed = velocity.x * fx + velocity.y * fz;
    sc.rearYield = sc.rearTime < (seen ? REAR_YIELD_S : REAR_REPORT_S) && Math.abs(dx * fz - dz * fx) < 5 &&
      (speed > 5 || (!seen && sense.observedY === undefined));
  }

  pickTurnaround(sc: StreetCop, dt: number, ctx: PoliceContext): void {
    const c = sc.car;
    this.turnaround.context = ctx;
    sc.turnScan -= dt;
    const remaining = sc.turnSide ? (sc.turnHeading - c.angle) * sc.turnSide : Math.PI;
    if (sc.mode !== 'chase' || c.stun > 0 || this.containment.front === sc || ctx.hidden || ctx.onFoot || remaining < 0.2) {
      if (sc.turnSide) this.endTurn(sc);
      return;
    }
    if (sc.turnSide && sc.threePoint.active && !sc.threePoint.update(c, sc.turnSide, remaining, dt)) {
      this.endTurn(sc);
      return;
    }
    if (sc.turnScan > 0 || (!sc.turnSide && (sc.rearYield || sc.rearTime <= 0 || c.speed < -1 || c.speed > REAR_TURN_SPEED))) return;
    sc.turnScan = TURNAROUND_SCAN_S;
    this.neighbors.length = 0;
    ctx.forEachVehicleInto?.(c.pos.x, c.pos.y, this.neighbors, TURNAROUND_SCAN_M);
    if (c.pos.distanceToSquared(ctx.player.pos) < TURNAROUND_SCAN_M ** 2 && !this.neighbors.includes(ctx.player)) {
      this.neighbors.push(ctx.player);
    }
    if (sc.turnSide) {
      if (sc.threePoint.active && !sc.threePoint.speed) return;
      const clear = sc.threePoint.active
        ? this.turnaround.threePointClear(c, this.neighbors, sc.turnSide, sc.threePoint.reversing ? 'reverse' : 'forward')
        : this.turnaround.clear(c, this.neighbors, sc.turnSide, Math.min(remaining, 1.15));
      if (!clear) this.endTurn(sc);
      return;
    }
    const target = sc.seenAge === 0 ? ctx.player.pos : this.sense.anchor;
    const lateral = (target.x - c.pos.x) * Math.cos(c.angle) - (target.y - c.pos.y) * Math.sin(c.angle);
    const side = Math.abs(lateral) > 1 ? Math.sign(lateral) : DRIVE_SIDE;
    if (this.turnaround.clear(c, this.neighbors, side, Math.PI)) sc.turnSide = side;
    else if (this.turnaround.clear(c, this.neighbors, -side, Math.PI)) sc.turnSide = -side;
    else {
      const velocity = sc.seenAge === 0 ? ctx.player.vel : this.sense.observedVelocity;
      const opposing = velocity.x * Math.sin(c.angle) + velocity.y * Math.cos(c.angle) < -2;
      if (!opposing || Math.abs(lateral) > 8 || Math.abs(c.roadGrade) > 0.12 || c.onViaduct ||
        !this.walls.clearPath(c, target.x, target.y, c.spec.wid / 2, false, Math.ceil(c.pos.distanceTo(target) / 2))) return;
      for (const phase of ['center', 'offset'] as const) {
        if (this.turnaround.threePointClear(c, this.neighbors, side, phase)) sc.turnSide = side;
        else if (this.turnaround.threePointClear(c, this.neighbors, -side, phase)) sc.turnSide = -side;
        else continue;
        sc.threePoint.start(phase === 'offset');
        break;
      }
      if (!sc.turnSide) return;
      sc.threePoint.update(c, sc.turnSide, Math.PI, dt);
    }
    sc.passAngle = NaN;
    sc.passing = sc.squeezing = sc.queueRecovery = false;
    sc.offset = 0;
    sc.rebindT = 0;
    sc.turnHeading = c.angle + sc.turnSide * Math.PI;
    sc.onRail = false;
    sc.wallScan = 0;
    sc.stuckT = 0;
  }

  private endTurn(sc: StreetCop): void {
    sc.turnSide = sc.wallScan = sc.rebindT = sc.rearTime = 0;
    sc.turnScan = 1;
    sc.threePoint.cancel();
  }
}
