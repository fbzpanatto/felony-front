import type { Vehicle } from '../../../models/vehicle';
import { curveLookahead } from '../../../models/curve-lookahead';
import { openRacingLine } from './bend-pass';
import { SoloTrail } from './solo-trail';
import { StreetWake } from './street-wake';
import { CONVOY_APPROACH, convoyExit } from './pursuit-convoy';
import { PursuitFlank, straightExit } from './pursuit-flank';
import { CONFIG } from '../../../models/constants';
import { turnSpeedFor } from '../../../models/drive-math';
import { clamp, lerp } from '../../../models/utils';
import { STREET_STOP_MARGIN } from '../../city/street-signals';
import type { AimPoint } from '../../traffic/car-step-motion';
import { nearestDir } from '../../traffic/grid-dir';
import { routeProgress } from '../../traffic/street/street-driver';
import { VERT_GATE } from '../../traffic/scan-passes';
import { nearestOnPaths, type PathHit, type StreetLaneGraph, type StreetPath } from '../../traffic/street/lane-graph';
import type { PoliceContext } from '../model';
import { apexOffset } from './pursuit-apex';
import { facingLane, likelyExit, pursuitTarget, preparingTurn, straightThrough } from './pursuit-junction';
import { pursuitExit, recoverExit } from './pursuit-road';
import { StreetRouteField } from './street-route';
import type { StreetSense } from './street-sense';
import type { StreetContainment } from './street-containment';
import type { CopClasses } from './street-cop-class';
import { leadTurn, pursuitBrake, racingLine } from './pursuit-driving';
import type { StreetWallSight } from './street-wall-sight';
import type { StreetCop } from './street-cop';
import type { StreetPoliceDeps } from './street-police-deps';
import { LOOK_BASE, LOOK_PER_MPS, DIRECT_EXIT, REBIND_EVERY, MIN_CURV, ROUTE_HEADING_SPEED } from './street-driving-limits';

const DIRECT_ENTER = 70;
const LOST_ROAD_M = 40;
const LEAD_MAX_S = 0.8;
const REBIND_M = 18;
const DETACH_M = 8;
const PATROL_SHARE = 0.9;
const SEARCH_SPEED = 20;
const OFFRAIL_LOOK = 20;
const WANDER_M = 25;
const CORNER_BRAKE_SHARE = 0.6;
const CORNER_FLOOR = 4;
const CORNER_REACH_M = 80;
const ROUTE_LOOK_S = 0.25;
const ROUTE_BUDGET_MS = 2;
const SEARCH_SPLIT_LOST_S = 0.5;
const SEARCH_SPLIT_REACH_M = 38;
const TEAM_TRAIL_M = 600;
const TRAIL_EXIT_M = 90;

export class StreetNavigation {
  readonly flank = new PursuitFlank();
  graph: StreetLaneGraph;
  paths: readonly StreetPath[];
  field: StreetRouteField;
  private routeLook = 0;
  private routeFrame?: number;
  searchSplit: { unit: StreetCop; approach: number; exit: number } | null = null;
  railAimDistance = 0;
  pilot?: SoloTrail;
  readonly trail = new SoloTrail(TEAM_TRAIL_M);
  readonly wake = new StreetWake();
  get solo(): boolean { return !!this.pilot; }
  set solo(active: boolean) { this.pilot = active ? new SoloTrail() : undefined; }
  playerTop = 0;
  interceptPath = -1;
  private readonly hit: PathHit = { path: 0, s: 0, dist: 0, seg: 0 };

  constructor(
    private readonly deps: StreetPoliceDeps,
    private readonly classes: CopClasses,
    private readonly sense: StreetSense,
    private readonly list: readonly StreetCop[],
    private readonly walls: StreetWallSight,
    private readonly containment: StreetContainment,
    readonly aim: AimPoint,
  ) {
    this.graph = deps.graph;
    this.paths = deps.graph.paths;
    this.field = new StreetRouteField(deps.graph, classes.medium.pursuitSpec);
  }

  reset(): void {
    this.pilot?.clear();
    this.trail.clear();
    this.wake.clear();
    this.routeLook = 0;
    this.flank.reset();
    this.routeFrame = undefined;
    this.searchSplit = null;
    this.field.invalidate();
    this.interceptPath = -1;
  }

  useGraph(graph = this.deps.graph, sameWorld = false): void {
    if (graph === this.graph) return;
    const previous = this.paths;
    if (!sameWorld) { this.pilot?.clear(); this.trail.clear(); this.wake.clear(); }
    else this.pilot?.recovery.reset();
    this.graph = graph;
    this.paths = graph.paths;
    this.field = new StreetRouteField(graph, this.classes.medium.pursuitSpec);
    this.searchSplit = null;
    this.interceptPath = -1;
    this.routeLook = 0;
    this.flank.reset();
    for (const sc of this.list) {
      sc.fieldSeq = -1;
      if (sameWorld && previous[sc.path]?.xs === this.paths[sc.path]?.xs &&
        (sc.next < 0 || this.paths[sc.path]?.succ.includes(sc.next))) continue;
      if (!sameWorld) {
        sc.turnSide = 0;
        sc.threePoint.cancel();
      }
      sc.shortcutWait = 0;
      sc.trackingRoad = sc.onRail = sc.roadOk = false;
      sc.next = -1;
      sc.rebindT = 0;
      if (!sc.turnSide && !sc.queueRecovery && sc.mode !== 'reverse') this.rebind(sc, 0);
    }
  }

  splitSearch(heat: number): void {
    const { anchorAge, observedVelocity } = this.sense;
    if (heat <= 0 || anchorAge === 0 || this.sense.trailCold()) {
      if (this.searchSplit) this.searchSplit.unit.fieldSeq = -1;
      this.searchSplit = null;
      return;
    }
    if (this.searchSplit || !this.field.valid || anchorAge < SEARCH_SPLIT_LOST_S || anchorAge >= CONFIG.COP_MEMORY ||
      observedVelocity.lengthSq() <= ROUTE_HEADING_SPEED ** 2) return;

    for (const lead of this.list) {
      if (!lead.onRail || lead.mode !== 'chase' || !lead.car.alive) continue;
      const approach = this.paths[lead.path]!;
      if (approach.kind !== 'lane' || approach.succ.length !== 2 || approach.length - lead.s > SEARCH_SPLIT_REACH_M) continue;
      const primary = this.paths[lead.next];
      if (!primary || !approach.succ.includes(primary.id) || primary.kind !== 'connector' ||
        this.graph.junctions[primary.junction]?.kind !== 'junction') continue;
      const alternate = this.paths[approach.succ[0] === primary.id ? approach.succ[1]! : approach.succ[0]!]!;
      const mainRoad = this.paths[primary.succ[0]!], sideRoad = this.paths[alternate.succ[0]!];
      if (alternate.kind !== 'connector' || alternate.junction !== primary.junction || mainRoad?.kind !== 'lane' ||
        sideRoad?.kind !== 'lane' || mainRoad.edgeId === sideRoad.edgeId ||
        !Number.isFinite(this.field.cost[alternate.id])) continue;
      const wing = this.list.find(unit => unit !== lead && unit.onRail && unit.mode === 'chase' && unit.car.alive && unit.car.stun <= 0 &&
        unit.path === approach.id && unit.s < lead.s && approach.length - unit.s <= SEARCH_SPLIT_REACH_M && unit.next === primary.id);
      if (!wing) continue;
      this.searchSplit = { unit: wing, approach: approach.id, exit: alternate.id };
      this.chooseNext(wing);
      return;
    }
  }

  route(dt: number, heat: number, frameTime?: number): void {
    if (heat <= 0 || this.sense.trailCold()) {
      this.field.invalidate();
      return;
    }
    this.routeLook -= dt;
    if (frameTime !== undefined && this.routeFrame === frameTime) return;
    const pending = this.field.pending;
    this.field.pump(ROUTE_BUDGET_MS);
    if (pending) {
      this.routeFrame = frameTime;
      return;
    }
    if (this.routeLook > 0) return;
    this.routeLook = ROUTE_LOOK_S;
    this.interceptPath = -1;
    let at = pursuitTarget(this.graph, this.sense, this.hit);
    if (at === undefined) return;
    const facing = this.solo ? -1 : facingLane(this.graph, this.sense, this.hit);
    const forward = at > this.hit.s;
    let path = this.paths[this.hit.path]!;
    if (this.pilot) at = this.pilot.recovery.target(this.list[0], path, this.hit.s, this.hit.seg, at, this.sense);
    if (path.kind === 'connector' && path.succ.length === 1 && at >= path.length) {
      at -= path.length;
      path = this.paths[path.succ[0]!]!;
    }
    at = Math.min(path.length, at);
    if (forward) this.interceptPath = path.id;
    if (this.field.valid && path.id === this.field.target && facing === this.field.facing) {
      this.field.targetS = at;
      if (!forward) return;
      for (const unit of this.list) {
        if ((unit.onRail || unit.trackingRoad) && unit.path === path.id && this.routed(unit)) this.chooseNext(unit);
      }
      return;
    }
    this.routeFrame = frameTime;
    this.field.build(path.id, at, ROUTE_BUDGET_MS, facing);
  }

  cancelSoloTurn(sc: StreetCop, ctx: PoliceContext): boolean {
    return !!this.pilot && this.field.valid && !this.field.pending &&
      (sc.path === this.field.target || sc.next === this.field.target) &&
      this.pilot.cancelTurn(sc, ctx, this.walls, this.deps.city);
  }

  chaseCap(sc: StreetCop): number {
    const top = sc.car.spec.maxSpeed;
    return !this.solo && this.playerTop > 0 ? Math.min(top, this.playerTop * sc.capScale) : top;
  }

  patrolStop(sc: StreetCop): number {
    const signals = this.graph === this.deps.graph ? this.deps.signals : undefined;
    if (!signals || sc.mode !== 'patrol' || !sc.onRail || sc.next < 0) return Infinity;
    const remaining = this.paths[sc.path]!.length - sc.s - sc.car.halfLen;
    signals.demand(sc.path, remaining);
    if (remaining < STREET_STOP_MARGIN - 0.00001 || signals.color(sc.path) === 'green') return Infinity;
    sc.jamT = 0;
    sc.stuckT = 0;
    return remaining - STREET_STOP_MARGIN;
  }

  pickDirect(sc: StreetCop, dist: number, ctx: PoliceContext, dt = 0): void {
    const c = sc.car, city = this.deps.city, sense = this.sense;
    sc.radioAim = !sense.airReport && sc.seenAge !== 0 && sense.observedY !== undefined && sense.anchorAge < CONFIG.COP_MEMORY
      && Math.abs(c.roadY - sense.observedY) < VERT_GATE && !city.isOnRoad(sense.anchor.x, sense.anchor.y, 0);
    if (sc.radioAim) dist = c.pos.distanceTo(sense.anchor);
    if (sc.trackingRoad) {
      sc.onRail = !sc.turnSide && !sc.queueRecovery && sc.mode !== 'reverse';
      sc.trackingRoad = false;
    }
    sc.direct = this.flank.unit !== sc && !sc.turnSide && !(sc.onRail && sc.passing) && sc.rearTime <= 0 && sc.escapeT <= 0 && sc.mode === 'chase' && (sc.seenAge === 0 || sc.radioAim)
      && (dist < (sc.direct ? DIRECT_EXIT : DIRECT_ENTER) ||
        (sc.seenAge === 0 && !c.onViaduct && dist <= CONFIG.COP_VIEW &&
          (ctx.player.pos.x - c.pos.x) * Math.sin(c.angle) + (ctx.player.pos.y - c.pos.y) * Math.cos(c.angle) > dist * 0.9));
    if (!sc.direct) { sc.grassPursuit = false; return; }
    this.predictAim(sc, dist, ctx);
    const contact = sc.radioAim ? sense.anchor : ctx.player.pos;
    const leavingRoad = !c.onPlaceRoad && !city.isOnRoad(contact.x, contact.y, 0) && !city.isOnRoad(this.aim.x, this.aim.z, 0);
    const crossingGrass = !c.onPlaceRoad && (leavingRoad || sc.grassPursuit || !city.isOnRoad(c.pos.x, c.pos.y, 0));
    let onGrass = false;

    const dx = this.aim.x - c.pos.x, dz = this.aim.z - c.pos.y;
    const radius = c.spec.wid * 0.5;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 2));
    if (c.onPlaceRoad) {
      sc.shortcutWait -= dt;
      if (sc.shortcutWait > 0 && sc.onRail) { sc.direct = false; return; }
      const levelGap = Math.abs(c.roadY - (sc.radioAim ? sense.observedY! : ctx.player.roadY));
      if (levelGap > VERT_GATE + dist * 0.22 || !this.walls.roadClear(c, this.aim.x, this.aim.z, city, steps)) {
        sc.shortcutWait = REBIND_EVERY;
        sc.grassPursuit = sc.direct = false;
        return;
      }
    } else {
      for (let i = 1; i <= steps; i++) {
        const x = c.pos.x + dx * i / steps, z = c.pos.y + dz * i / steps;
        const road = city.isOnRoad(x, z, 0);
        onGrass ||= !road;
        if (!crossingGrass && !road) { sc.grassPursuit = false; sc.direct = false; return; }
      }
    }
    if (!c.onPlaceRoad && !c.onViaduct && !this.walls.clearPath(c, this.aim.x, this.aim.z, radius, false, steps)) {
      sc.grassPursuit = false;
      sc.direct = false;
      return;
    }
    sc.grassPursuit = crossingGrass && onGrass;
    if (!crossingGrass && !sc.queueRecovery && !sc.radioAim && !ctx.onFoot &&
      (c.onPlaceRoad || (!sc.passing && this.containment.front !== sc)) && this.followBend(sc, dt, dx, dz)) {
      sc.direct = false;
      return;
    }
    sc.trackingRoad = c.onPlaceRoad && sc.onRail && !sc.passing && !sc.queueRecovery;
    sc.onRail = false;
  }

  private followBend(sc: StreetCop, dt: number, dx: number, dz: number): boolean {
    if (!this.field.valid || sc.car.speed < 0) return false;
    if (!sc.onRail) {
      sc.bendScan -= dt;
      if (sc.bendScan > 0) return false;
      sc.bendScan = REBIND_EVERY;
      sc.rebindT = 0;
      this.rebind(sc, dt);
      sc.rebindT = 0;
    }
    if (!sc.onRail || !Number.isFinite(this.field.cost[sc.path])) return false;
    const lane = this.paths[sc.path]!, k = sc.seg, c = sc.car;
    const fx = lane.fx[k]!, fz = lane.fz[k]!;
    if (lane.kind === 'uturn' || fx * Math.sin(c.angle) + fz * Math.cos(c.angle) < 0.7 ||
      dx * fx + dz * fz <= 0) return false;
    if (this.rerouteDue(sc)) this.chooseNext(sc);
    if (lane.kind === 'lane' && !c.onPlaceRoad && dx * dx + dz * dz > DIRECT_ENTER ** 2) return false;
    const limit = this.railSpeed(sc);
    if (this.cornering(sc, limit)) return !this.sense.contraflow || !straightThrough(sc, lane, dx, dz, limit);
    if (!sc.bend || sc.bendDistance >= lane.length - sc.s &&
      (sc.path === this.field.target || this.paths[sc.next]?.kind === 'uturn')) return false;
    if (sc.path === this.field.target && this.field.targetS < sc.s + sc.bendDistance) return false;
    const across = dx * fz - dz * fx;
    if (lane.kind !== 'connector' && Math.sign(sc.bend) * across < 1.5) return false;
    return sc.bendDistance <= LOOK_BASE + LOOK_PER_MPS * c.speed + 6 || limit < c.speed + 2;
  }

  predictAim(sc: StreetCop, dist: number, ctx: PoliceContext): void {
    const player = ctx.player;
    const pos = sc.radioAim ? this.sense.anchor : player.pos;
    const velocity = sc.radioAim ? this.sense.observedVelocity : player.vel;
    const drifting = !sc.radioAim && !ctx.onFoot && (player.drifting || player.driftSpinT > 0);
    const horizon = !drifting ? LEAD_MAX_S : player.onPlaceRoad && player.driftSpinT <= 0 ? 0.35 : 0;
    let lead = clamp(dist / Math.max(Math.abs(sc.car.speed), 10), 0, horizon);
    if (this.pilot && sc.next < 0 && !sc.radioAim) lead = this.pilot.limitLead(this.paths[sc.path], player, lead);
    this.aim.x = pos.x + velocity.x * lead;
    this.aim.z = pos.y + velocity.y * lead;
    if (!drifting && !sc.radioAim && !ctx.onFoot) leadTurn(player, lead, this.aim);
    sc.predicting = lead > 0 && velocity.lengthSq() > 0;
  }

  rerouteDue(sc: StreetCop): boolean {
    return sc.fieldSeq !== this.field.seq && this.routed(sc);
  }

  private routed(sc: StreetCop): boolean {
    if (!this.field.valid || (sc.mode !== 'chase' && sc.mode !== 'search')) return false;
    if (sc.mode !== 'search') return true;
    return sc.path !== this.field.target || Math.abs(sc.s - this.field.targetS) >= WANDER_M;
  }

  chooseNext(sc: StreetCop): void {
    this.selectExit(sc);
    const proposed = sc.next;
    sc.next = pursuitExit(sc.car, this.paths, this.paths[sc.path]!, sc.next, this.field.cost);
    sc.trace?.exit(sc, this, proposed);
  }
  private selectExit(sc: StreetCop): void {
    const path = this.paths[sc.path]!;
    const routed = this.routed(sc);
    sc.fieldSeq = routed ? this.field.seq : -1;
    const trail = this.pilot?.exit(path) ?? -1;
    if (trail >= 0) { sc.next = trail; return; }
    const flank = this.flank.next(sc, path);
    if (flank !== undefined && path.succ.includes(flank)) { sc.next = flank; return; }
    const followed = this.trailExit(sc, path);
    if (followed >= 0) { sc.next = followed; return; }
    const split = this.searchSplit;
    if (split?.unit === sc && split.approach === path.id && path.succ.includes(split.exit)) {
      sc.next = split.exit;
      return;
    }
    if (routed) {
      if (this.pilot && path.id === this.field.target && path.succ.length > 1) {
        sc.next = this.field.targetS >= sc.s ? -1 : straightExit(this.paths, path);
        return;
      }
      if (path.id === this.field.target && path.succ.length && this.sense.observedVelocity.lengthSq() > 0) {
        sc.next = likelyExit(this.paths, path, this.sense, this.field.targetS);
        return;
      }
      const n = path.id === this.field.target ? -1 : this.field.next(path.id);
      if (n >= 0) { sc.next = this.sense.anchorAge === 0 ? convoyExit(this, this.list, sc, n) : n; return; }
    }
    const prefer = path.prefer.length ? path.prefer : path.succ;
    sc.next = prefer.length === 0 ? -1 : prefer.length === 1 ? prefer[0]! : prefer[Math.floor(Math.random() * prefer.length)]!;
  }

  recordTrail(player: Vehicle, seen: boolean): void {
    if (this.pilot) return;
    if (seen) { this.trail.record(player); this.wake.record(player); }
    else if (this.sense.trailCold()) { this.trail.clear(); this.wake.clear(); }
  }

  followTrail(sc: StreetCop): void {
    if (!sc.onRail && !sc.trackingRoad || this.paths[sc.path]!.length - sc.s > TRAIL_EXIT_M) return;
    const exit = this.trailExit(sc, this.paths[sc.path]!);
    if (exit >= 0 && exit !== sc.next) this.chooseNext(sc);
  }

  private trailExit(sc: StreetCop, path: StreetPath): number {
    if (this.pilot || !sc.cls.followTrail || sc.mode !== 'chase' || path.kind !== 'lane' || path.succ.length < 2) return -1;
    return this.trail.choose(path, this.paths, sc.car);
  }

  bind(sc: StreetCop, path: number, s: number, seg: number): void {
    const lane = this.paths[path]!;
    sc.path = path;
    sc.s = s;
    sc.seg = seg;
    sc.onRail = true;
    this.chooseNext(sc);
    sc.car.dir = nearestDir(lane.fx[seg]!, lane.fz[seg]!);
    sc.car.lane = 0;
  }

  rebind(sc: StreetCop, dt: number): void {
    sc.rebindT -= dt;
    if (sc.rebindT > 0) return;
    sc.rebindT = REBIND_EVERY;
    const c = sc.car;
    sc.roadOk = sc.lostT > 0 && nearestOnPaths(this.graph, c.pos.x, c.pos.y, true, LOST_ROAD_M, 0, 0, this.hit, c.roadY);
    if (sc.roadOk) {
      const path = this.paths[this.hit.path]!, k = this.hit.seg;
      const u = clamp((this.hit.s - path.cum[k]!) / (path.cum[k + 1]! - path.cum[k]! || 1), 0, 1);
      sc.roadX = lerp(path.xs[k]!, path.xs[k + 1]!, u);
      sc.roadZ = lerp(path.zs[k]!, path.zs[k + 1]!, u);
    }
    if (!nearestOnPaths(this.graph, c.pos.x, c.pos.y, !c.onPlaceRoad, REBIND_M, Math.sin(c.angle), Math.cos(c.angle), this.hit, c.roadY)) return;
    recoverExit(sc, this, this.hit, this.walls);
    const path = this.paths[this.hit.path]!, k = this.hit.seg;
    const u = clamp((this.hit.s - path.cum[k]!) / (path.cum[k + 1]! - path.cum[k]! || 1), 0, 1);
    if (!c.onViaduct && !this.walls.clearPath(c, lerp(path.xs[k]!, path.xs[k + 1]!, u),
      lerp(path.zs[k]!, path.zs[k + 1]!, u), c.spec.wid / 2, false, Math.max(1, Math.ceil(this.hit.dist / 2)))) return;
    this.bind(sc, this.hit.path, this.hit.s, this.hit.seg);
  }

  cornering(sc: StreetCop, limit: number): boolean {
    const c = sc.car;
    const lane = this.paths[sc.path]!;
    return c.onPlaceRoad && sc.mode === 'chase' && (lane.kind === 'connector' ||
      sc.path === this.field.target && sc.seenAge === 0 && preparingTurn(lane, this.paths[sc.next], lane.length - sc.s, this.sense.turnRate) ||
      !!sc.bend && (sc.bendDistance < Math.max(12, c.speed) || limit < c.speed + 2));
  }

  railSpeed(sc: StreetCop): number {
    const c = sc.car;
    const path = this.paths[sc.path]!;
    const cap = sc.mode === 'chase' ? this.chaseCap(sc) : sc.mode === 'search' ? Math.min(SEARCH_SPEED, c.spec.maxSpeed) : Math.min(path.speedLimit * PATROL_SHARE, c.spec.maxSpeed);
    const chase = sc.mode === 'chase';
    sc.bend = 0;
    sc.bendDistance = Infinity;
    const g = c.spec.maxLateralG * (chase ? sc.grip : 1);
    const brake = 2 * (chase ? pursuitBrake(c, sc.grip) : c.spec.brake * CORNER_BRAKE_SHARE);
    const planningSpeed = c.onPlaceRoad ? Math.min(cap, Math.max(0, c.speed) + 8) : cap;
    const reach = chase ? planningSpeed * planningSpeed / brake + 0.14 * Math.max(0, c.speed) : Math.min(CORNER_REACH_M, cap * cap / brake);
    let limit = this.cornerCap(path, sc.seg, sc.s, 0, reach, g, brake, cap, sc);
    let offset = path.length - sc.s;
    let id = sc.next;
    const depth = !chase ? 1 : c.onPlaceRoad ? 4 : 2;
    for (let count = 0; count < depth && id >= 0 && offset < reach; count++) {
      const next = this.paths[id]!;
      limit = this.cornerCap(next, 0, 0, offset, reach, g, brake, limit, sc);
      if (next.id === this.field.target || count + 1 === depth) break;
      offset += next.length;
      id = this.flank.next(sc, next) ?? (next.succ.length === 1 ? next.succ[0]! : c.onPlaceRoad ? this.field.next(id) : -1);
    }
    return limit;
  }

  private cornerCap(path: StreetPath, seg: number, s: number, offset: number, reach: number, g: number, brake: number, limit: number, sc: StreetCop): number {
    const chase = sc.mode === 'chase';
    const reaction = chase ? 0.14 * Math.max(0, sc.car.speed) : 0;
    const pace = !chase ? 1 : sc.car.onPlaceRoad ? 1 : sc.car.type === 'interceptor-c5' ? 1.035 : sc.car.type === 'swat' ? 1.015 : 1.025;
    const connector = chase && path.kind === 'connector' && sc.bendDistance === Infinity;
    for (let k = seg; k < path.xs.length - 1; k++) {
      const d = offset + Math.max(0, path.cum[k]! - s);
      if (d > reach) break;
      const curv = chase ? this.field.pursuitCurvature(path, k) : this.field.curvature(path.id, k);
      if (curv <= MIN_CURV) continue;
      if (connector) {
        const span = path.cum[k + 1]! - path.cum[k]!;
        const turn = span > 0 ? (path.angle[k + 1]! - path.angle[k]!) / span : 0;
        if (Math.abs(turn) > Math.max(0.012, Math.abs(sc.bend))) {
          sc.bend = turn;
          sc.bendDistance = d + span / 2;
        }
      } else if (chase && curv > 0.012 && d < sc.bendDistance && path.kind === 'lane') {
        sc.bend = Math.sign(path.angle[k + 1]! - path.angle[k]!) * curv;
        sc.bendDistance = d;
      }
      const flowing = chase && sc.car.onPlaceRoad && path.kind === 'lane' && curv < 0.018 && !sc.close && sc.grip > 0.95;
      const free = chase && !sc.passing && !sc.queueRecovery && sc.grip >= 0.95;
      const opening = free && (this.solo || !sc.close && !sc.support) && path.kind === 'connector' && !path.ring &&
        path.cum[k]! > path.length * 0.6 && Math.abs(path.angle[path.angle.length - 1]! - path.angle[k]!) < 0.18;
      let factor = flowing || opening ? 0.97 : pace;
      let radius = 1 / curv;
      if (this.solo && free) {
        factor = opening ? 1.05 : 1;
        if (!opening && path.kind === 'connector') radius -= Math.min(1.2, radius * 0.15);
      }
      const v = Math.max(CORNER_FLOOR, turnSpeedFor(radius, g) * factor);
      limit = Math.min(limit, Math.sqrt(v * v + brake * Math.max(0, d - reaction)));
    }
    return limit;
  }

  offRailAim(sc: StreetCop): void {
    const c = sc.car;
    if (sc.roadOk && sc.lostT > 0) {
      this.aim.x = sc.roadX;
      this.aim.z = sc.roadZ;
      return;
    }
    if (sc.mode === 'chase' || sc.mode === 'search') {
      this.aim.x = this.sense.anchor.x;
      this.aim.z = this.sense.anchor.y;
      return;
    }
    this.aim.x = c.pos.x + Math.sin(c.angle) * OFFRAIL_LOOK;
    this.aim.z = c.pos.y + Math.cos(c.angle) * OFFRAIL_LOOK;
  }

  aimRail(sc: StreetCop, look: number, neighbors?: readonly Vehicle[]): void {
    const path = this.paths[sc.path]!;
    if (sc.mode === 'chase' && sc.car.onPlaceRoad && sc.bend && sc.bendDistance < look) {
      if (path.kind === 'lane' && (!this.solo || (sc.seenAge < CONFIG.COP_MEMORY || this.sense.airReport) && openRacingLine(sc, neighbors, look))) {
        look = curveLookahead(look, sc.bend, sc.car.spec.wid / 8);
      } else if (this.solo && path.kind === 'connector' && sc.car.pos.distanceToSquared(this.sense.anchor) > DIRECT_EXIT ** 2) {
        look = curveLookahead(look, sc.bend, sc.car.spec.wid / 4);
      }
    }
    let target = path, at = sc.s + look, k = sc.seg;
    if (at > path.length && sc.next >= 0) {
      at -= path.length;
      target = this.paths[sc.next]!;
      k = 0;
    }
    at = Math.min(at, target.length);
    this.railAimDistance = target === path ? at - sc.s : path.length - sc.s + at;
    const last = target.xs.length - 2;
    while (k < last && target.cum[k + 1]! < at) k++;
    const span = target.cum[k + 1]! - target.cum[k]!;
    const u = span > 0 ? clamp((at - target.cum[k]!) / span, 0, 1) : 0;
    const x = lerp(target.xs[k]!, target.xs[k + 1]!, u), z = lerp(target.zs[k]!, target.zs[k + 1]!, u);
    let offset = sc.offset;
    if (sc.mode === 'chase' && !sc.passing && !offset && !sc.car.onViaduct && target.kind !== 'uturn') {
      const apex = sc.bendDistance + (this.solo && target.kind === 'connector' ? 1 : 0);
      const line = racingLine(sc.car, sc.bend, apex, look);
      offset = apexOffset(sc, target, k, x, z, this.pilot?.lineOffset(target, k, x, z, line) ?? line, this.walls, this.deps.city, this.solo);
    }
    if (sc.trace) sc.trace.railOffset = offset;
    this.aim.x = x - target.fz[k]! * offset;
    this.aim.z = z + target.fx[k]! * offset;
  }
  follow(sc: StreetCop, dt: number): void {
    const c = sc.car;
    const path = this.paths[sc.path]!;
    let ds = c.onPlaceRoad && c.speed > 0 ? routeProgress(c, path, sc.seg, sc.s, dt) : (c.vel.x * path.fx[sc.seg]! + c.vel.y * path.fz[sc.seg]!) * dt;
    if (!sc.direct && !sc.passing && c.speed > 0 && Math.hypot(c.pos.x - this.aim.x, c.pos.y - this.aim.z) < c.halfLen) {
      // A cut corner can reach the lookahead before projected travel catches up.
      ds = this.railAimDistance;
    }
    if (sc.trackingRoad) sc.onRail = true;
    this.advance(sc, ds);
    if (!this.solo && !sc.direct && sc.onRail && sc.mode === 'chase' && sc.path === path.id && path.succ.length > 1 &&
        this.field.valid && !this.field.pending && this.sense.anchorAge === 0) {
      const remaining = path.length - sc.s;
      const approach = !sc.close && remaining <= CONVOY_APPROACH && remaining + ds > CONVOY_APPROACH;
      const recheck = remaining <= 40 && remaining + ds > 40 && sc.next === this.field.next(path.id) &&
        this.field.target !== path.id && this.flank.unit !== sc && sc.coverExit < 0 && (!sc.support || sc.support > 3);
      if (approach || recheck) this.chooseNext(sc);
    }
    if (!sc.onRail) { sc.trackingRoad = false; return; }
    const lane = this.paths[sc.path]!;
    const k = sc.seg;
    const span = lane.cum[k + 1]! - lane.cum[k]!;
    const u = span > 0 ? clamp((sc.s - lane.cum[k]!) / span, 0, 1) : 0;
    const x = lane.xs[k]! + (lane.xs[k + 1]! - lane.xs[k]!) * u, z = lane.zs[k]! + (lane.zs[k + 1]! - lane.zs[k]!) * u;
    if ((c.pos.x - x) ** 2 + (c.pos.y - z) ** 2 > DETACH_M * DETACH_M) sc.onRail = false;
    if (sc.trackingRoad) {
      sc.trackingRoad = sc.onRail;
      sc.onRail = false;
    }
  }
  private advance(sc: StreetCop, ds: number): void {
    sc.s = Math.max(0, sc.s + ds);
    for (let path = this.paths[sc.path]!; sc.s >= path.length; path = this.paths[sc.path]!) {
      if (sc.next < 0) {
        sc.s = path.length;
        sc.onRail = false;
        return;
      }
      const to = this.paths[sc.next]!;
      if (this.searchSplit?.unit === sc && this.searchSplit.approach === path.id) this.searchSplit.approach = -1;
      sc.s -= path.length;
      sc.path = to.id;
      sc.seg = 0;
      this.chooseNext(sc);
      sc.car.dir = nearestDir(to.fx[0]!, to.fz[0]!);
    }
    const lane = this.paths[sc.path]!;
    const last = lane.xs.length - 2;
    let k = sc.seg;
    while (k < last && lane.cum[k + 1]! < sc.s) k++;
    while (k > 0 && lane.cum[k]! > sc.s) k--;
    sc.seg = k;
  }
}
