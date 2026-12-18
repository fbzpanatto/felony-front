import { Vector2 } from 'three';
import { approachSeconds } from './pursuit-pressure';
import type { StreetNavigation } from './street-navigation';
import { CONFIG } from '../../../models/constants';
import { DRIVE_SIDE } from '../../../models/road-profile';
import type { Vehicle } from '../../../models/vehicle';
import { VERT_GATE } from '../../traffic/scan-passes';
import type { PoliceContext } from '../model';
import type { StreetContainment } from './street-containment';
import type { StreetCop } from './street-cop';
import { DIRECT_EXIT } from './street-driving-limits';
import type { StreetSense } from './street-sense';
import { type StreetTurnaround, type TurnOrigin, TURNAROUND_SCAN_M, TURNAROUND_SPEED } from './street-turnaround';
import type { StreetWallSight } from './street-wall-sight';

const REAR_REPORT_S = 1.2;
const REAR_YIELD_S = 2.6;
export const REAR_TURN_SPEED = 14;
const TURNAROUND_SCAN_S = 0.18;

export class StreetReturnPlanner {
  private readonly origin: TurnOrigin = { pos: new Vector2(), angle: 0, speed: 0, delay: 0 };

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
    const keepOpening = wasRear && sc.onRail && sc.openingPath === sc.path && sc.s <= sc.openingS + 1;
    sc.openingPath = -1;
    sc.openingScan = wasRear ? sc.openingScan - dt : 0;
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
    if (keepOpening) sc.openingPath = sc.path;
    const velocity = seen ? ctx.player.vel : sense.observedVelocity;
    const speed = velocity.x * fx + velocity.y * fz;
    sc.rearYield = sc.rearTime < (seen ? REAR_YIELD_S : REAR_REPORT_S) && Math.abs(dx * fz - dz * fx) < 5 &&
      (speed > 5 || (!seen && sense.observedY === undefined));
  }

  brakeForPass(sc: StreetCop, ctx: PoliceContext): boolean {
    const c = sc.car;
    if (sc.mode !== 'chase' || c.speed < 0 || sc.turnSide || sc.rearYield || sc.escapeT > 0 ||
      sc.queueRecovery || sc.passing || sc.squeezing || sc.boxing || sc.pitArmed || c.onViaduct ||
      c.stun > 0 || c.drifting || ctx.onFoot || ctx.hidden || this.containment.front) return false;
    const seen = sc.seenAge === 0;
    if (!seen && (!sc.rearTime || this.sense.anchorAge > REAR_REPORT_S)) return false;
    if (seen && Math.abs(c.roadY - ctx.player.roadY) > VERT_GATE) return false;
    const target = seen ? ctx.player.pos : this.sense.anchor;
    const velocity = seen ? ctx.player.vel : this.sense.observedVelocity;
    const fx = Math.sin(c.angle), fz = Math.cos(c.angle);
    const approach = -(velocity.x * fx + velocity.y * fz);
    if (approach < 5 || Math.abs(velocity.x * fz - velocity.y * fx) > approach * 0.3) return false;
    const dx = target.x - c.pos.x, dz = target.y - c.pos.y;
    const along = dx * fx + dz * fz;
    const side = Math.abs(dx * fz - dz * fx);
    if (side > 7 || along > (c.speed + approach) * 0.8 || (along < -4 && c.speed <= REAR_TURN_SPEED)) return false;
    if (along > 0 && side < (c.spec.wid + ctx.player.spec.wid) / 2 + 0.5) return false;
    return along >= -4 || sc.rearTime > 0;
  }

  fasterByRoad(sc: StreetCop, nav: StreetNavigation, threePoint = false): boolean {
    if (!sc.onRail || !sc.rearTime || sc.turnSide || sc.rearYield || sc.jamT > 0 || sc.passing ||
        sc.queueRecovery || sc.pitArmed || sc.boxing || nav.field.target !== nav.interceptPath) return false;
    const c = sc.car;
    const speed = Math.min(nav.chaseCap(sc), Math.max(8, c.speed + 5));
    const route = approachSeconds(nav, sc.path, sc.s, speed);
    const radius = c.wheelbase / Math.tan(c.spec.steerMax);
    const local = Math.max(0, c.speed - TURNAROUND_SPEED) / c.spec.brake +
      Math.PI * radius / TURNAROUND_SPEED + (threePoint ? 2 : 0) + c.pos.distanceTo(this.sense.anchor) / speed;
    return route + 0.6 < local;
  }

  pickTurnaround(sc: StreetCop, dt: number, ctx: PoliceContext, nav?: StreetNavigation): void {
    const c = sc.car;
    this.turnaround.context = ctx;
    sc.turnScan -= dt;
    const remaining = sc.turnSide ? (sc.turnHeading - c.angle) * sc.turnSide : Math.PI;
    if (sc.mode !== 'chase' || c.stun > 0 || this.containment.front === sc || ctx.hidden || ctx.onFoot || remaining < 0.2) {
      if (sc.turnSide) this.endTurn(sc);
      return;
    }
    if (sc.turnSide && nav?.cancelSoloTurn(sc, ctx)) {
      this.endTurn(sc);
      sc.trace?.cancel('retorno cancelado · mesmo sentido');
      return;
    }
    if (sc.turnSide && sc.threePoint.active && !sc.threePoint.update(c, sc.turnSide, remaining, dt)) {
      this.endTurn(sc);
      return;
    }
    if (sc.turnScan > 0 || (!sc.turnSide && (sc.pitArmed || sc.passing || sc.squeezing || sc.rearYield || sc.rearTime <= 0 || c.speed < -1 || c.speed > REAR_TURN_SPEED))) return;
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
      if (nav && this.fasterByRoad(sc, nav, true)) {
        sc.rearTime = 0;
        return;
      }
      for (const phase of ['center', 'offset'] as const) {
        if (this.turnaround.threePointClear(c, this.neighbors, side, phase)) sc.turnSide = side;
        else if (this.turnaround.threePointClear(c, this.neighbors, -side, phase)) sc.turnSide = -side;
        else continue;
        sc.threePoint.start(phase === 'offset');
        break;
      }
      if (!sc.turnSide) {
        if (nav && !nav.solo && sc.onRail && !sc.boxing && !sc.pitReady && !c.drifting &&
            sc.openingPath < 0 && sc.openingScan <= 0) this.findOpening(sc, nav);
        return;
      }
      sc.threePoint.update(c, sc.turnSide, Math.PI, dt);
    }
    sc.openingPath = -1;
    sc.passAngle = NaN;
    sc.passing = sc.squeezing = sc.queueRecovery = false;
    sc.offset = 0;
    sc.rebindT = 0;
    sc.turnHeading = c.angle + sc.turnSide * Math.PI;
    sc.onRail = false;
    sc.wallScan = 0;
    sc.stuckT = 0;
  }

  approachLimit(sc: StreetCop): number {
    if (!sc.onRail || sc.openingPath !== sc.path || sc.turnSide || sc.passing || sc.queueRecovery ||
        sc.boxing || sc.pitArmed || sc.pitReady || sc.rearYield) return REAR_TURN_SPEED - 1;
    const remaining = Math.max(0, sc.openingS - sc.s - 1);
    return Math.min(REAR_TURN_SPEED - 1, Math.sqrt(4 ** 2 + 1.2 * sc.car.spec.brake * sc.grip * remaining));
  }

  private findOpening(sc: StreetCop, nav: StreetNavigation): void {
    sc.openingScan = 0.5;
    const lane = nav.paths[sc.path]!, c = sc.car, probe = this.origin;
    if (lane.ring || lane.kind === 'uturn' || sc.grip < 0.85) return;
    let k = sc.seg;
    for (let d = 5; d <= 20 && sc.s + d < lane.length; d += 5) {
      const at = sc.s + d;
      while (k + 1 < lane.fx.length && lane.cum[k + 1]! < at) k++;
      const dx = lane.fx[k]!, dz = lane.fz[k]!;
      probe.angle = Math.atan2(dx, dz);
      if (Math.cos(probe.angle - c.angle) < 0.85) break;
      probe.pos.set(lane.xs[k]! + dx * (at - lane.cum[k]!), lane.zs[k]! + dz * (at - lane.cum[k]!));
      if (!this.walls.clearPath(c, probe.pos.x, probe.pos.y, c.spec.wid / 2, true, Math.ceil(d / 2))) break;
      probe.delay = d / Math.max(TURNAROUND_SPEED, c.speed);
      for (const side of [1, -1]) {
        if (!this.turnaround.clear(c, this.neighbors, side, Math.PI, probe) &&
            !this.turnaround.threePointClear(c, this.neighbors, side, 'center', probe)) continue;
        sc.openingPath = sc.path;
        sc.openingS = at;
        return;
      }
    }
  }

  private endTurn(sc: StreetCop): void {
    sc.turnSide = sc.wallScan = sc.rebindT = sc.rearTime = 0;
    sc.turnScan = 1;
    sc.threePoint.cancel();
  }
}
