import { TrafficConflict } from './traffic-conflict';
import { FootPursuit } from '../foot-pursuit';
import type { SightLines } from '../../graphics/sight-lines';
import * as THREE from 'three';
import { CONFIG } from '../../../models/constants';
import { variantFor } from '../../vehicles/factory/vehicle-mix';
import { DRIVE_SIDE } from '../../../models/road-profile';
import type { WaveEscalation } from '../../../models/escalation';
import { stopProfile, turnSpeedFor } from '../../../models/drive-math';
import type { PoliceState } from '../../../models/types';
import { checkOBBCollision, clamp, lerp, TAU, wrapAngle } from '../../../models/utils';
import { terrainGrip, terrainSpeedScale } from '../../../models/vehicle-physics';
import { Vehicle } from '../../../models/vehicle';
import type { VehicleEngineEffects } from '../../../models/vehicle-visuals';
import type { AudioService } from '../../audio.service';
import { STREET_STOP_MARGIN, type StreetSignalsApi } from '../../city/street-signals';
import { updateVehicleSupport } from '../../game/vehicle-support';
import { WorldHit, type WorldHitCity } from '../../game/world-hit';
import type { GraphicsService } from '../../graphics.service';
import type { AimPoint } from '../../traffic/car-step-motion';
import { nearestDir } from '../../traffic/grid-dir';
import { stepSpin } from '../../traffic/crash-react';
import { scanVehicleGaps, VERT_GATE } from '../../traffic/scan-passes';
import type { ConsolidatedScan } from '../../traffic/sensors';
import { nearestOnPaths, type PathHit, type StreetLaneGraph, type StreetPath } from '../../traffic/street/lane-graph';
import type { VehicleFactoryService } from '../../vehicle-factory.service';
import { clearVehiclePath } from '../clear-vehicle-path';
import { flashSiren } from '../siren';
import { HUD_PRIORITY, type PoliceContext } from '../model';
import type { SpawnHidden } from '../spawn-view';
import { StreetRouteField } from './street-route';
import type { StreetHeli } from './street-heli';
import type { PitCop, StreetPit } from './street-pit';
import { StreetSense, type Watcher } from './street-sense';
import { StreetContainment } from './street-containment';
import { buildCopClasses, pickCopClass, type CopClass, type CopClasses } from './street-cop-class';
import { inSpawnCone, isHeadOn } from './street-head-on';
import { SHOVE_SPEED, StreetShove } from './street-shove';
import { ThreePointTurn, StreetTurnaround, TURNAROUND_SCAN_M, TURNAROUND_SPEED, TURNAROUND_STEER_SPEED } from './street-turnaround';

import { leadTurn, pursuitBrake, racingLine, slideRecovery } from './pursuit-driving';
import { StreetWallSight, WALL_SCAN_PERIOD } from './street-wall-sight';

type CopMode = Extract<PoliceState, 'patrol' | 'chase' | 'search' | 'reverse'>;


export interface StreetPoliceStats { spawned: number; despawned: number; recycled: number; reverses: number; destroyed: number }

export interface StreetPoliceDeps {
  readonly graph: StreetLaneGraph;
  readonly signals?: StreetSignalsApi;
  readonly cops: Vehicle[];
  readonly pool: Vehicle[];
  readonly city: WorldHitCity;
  readonly graphics: VehicleEngineEffects & Pick<GraphicsService, 'sparks' | 'explosion'>;
  readonly audio: Pick<AudioService, 'explosion'> & Partial<Pick<AudioService, 'horn'>>;
  readonly vehicleFactory: Pick<VehicleFactoryService, 'createMesh' | 'lampMatTail' | 'lampMatBrake'>;
  readonly hidden: SpawnHidden;
  readonly scene: THREE.Scene;
  readonly esc: () => WaveEscalation;
  readonly pit?: StreetPit;
  readonly air?: StreetHeli;
  readonly classRoll?: () => number;
}

const SEEN_AGE = 0.25;
const LOOK_BASE = 6;
const LOOK_PER_MPS = 0.5;
const DIRECT_ENTER = 70;
const DIRECT_EXIT = 90;
const LOST_ROAD_M = 40;
const LOST_RECYCLE_S = 4;
const LEAD_MAX_S = 0.8;
const HOLD_M = 8;
const HOLD_GAIN = 0.8;
const REBIND_M = 18;
const REBIND_EVERY = 0.2;
const DETACH_M = 8;
const STUCK_SPEED = 1;
const STUCK_WANT = 5;
const STUCK_S = 1.2;
const REVERSE_S = 1.7;
const REVERSE_SPEED = 7;
const REVERSE_CHECK_M = 8;
const POLICE_OFFROAD_MULT = 0.75;
const ESCAPE_S = 0.55;
const REAR_REPORT_S = 1.2;
const REAR_YIELD_S = 2.6;
const REAR_YIELD_SPEED = 10;
const REAR_TURN_SPEED = 14;
const TURNAROUND_SCAN_S = 0.18;
const RECYCLE_S = 10;
const HIDDEN_R = 5;
const OVERTAKE_RATE = 4;
const OVERTAKE_SLOWER = 2;
const GAP_LOOK_MIN = 24;
const GAP_LOOK_PER_MPS = 1.4;
const PASS_ALIGNMENT_S = 0.8;
const GAP_LEFT_M = 9;
const GAP_RIGHT_M = 5;
const GAP_OWN_M = 0.6;
const GAP_PASS_EXTRA = 12;
const GAP_CURB_BIAS = 2.5;
const GAP_PAD = 0.5;
const SQUEEZE_SPEED = 12;
const GAP_ONCOMING_BIAS = 1.5;
const GAP_ONCOMING_LOOK = 1.5;
const GAP_ENTRY_MIN = 6;
const GAP_ENTRY_BASE = 12;
const GAP_ENTRY_PER_MPS = 0.5;
const GAP_REAR_M = 2;
const GAP_INSET_MAX = 0.8;
const GAP_CARS = 32;
const PATROL_SHARE = 0.9;
const SEARCH_SPEED = 20;
const OFFRAIL_SPEED = 12;
const OFFRAIL_LOOK = 20;
const WANDER_M = 25;
const CORNER_BRAKE_SHARE = 0.6;
const CORNER_FLOOR = 4;
const CORNER_REACH_M = 80;
const MIN_CURV = 1e-6;
const GAP_BRAKE_SHARE = 0.6;
const SCAN_REACH_MIN = 8;
const SCAN_REACH_BASE = 6;
const SCAN_REACH_PER_MPS = 1.6;
const SCAN_PAD = 20;
const SCAN_MAX = 80;
const DISTANT_SUSPENSION_M = 42;
const ROUTE_LOOK_S = 0.25;
const ROUTE_EVERY_S = 0.5;
const ROUTE_BUDGET_MS = 2;
const ROUTE_SNAP_M = 18;
const ROUTE_HEADING_SPEED = 2;
const SEARCH_SPLIT_LOST_S = 0.5;
const SEARCH_SPLIT_REACH_M = 38;
const SPAWN_SNAP_M = 18;
const SPAWN_CLEAR_M = 7;
const SPAWN_BASE_S = 2.6;
const SPAWN_PER_HEAT_S = 0.35;
const SPAWN_MIN_S = 0.7;
const HEAT_UNITS_GAIN = 1.9;
const MIN_WANTED = 2;
const EFFECT_M = 110;
const QUEUE_CAP = 32;
const COP_COLOR = 0x161b2e;
const EXPLOSION_COLOR = 0x3d6bff;
const EXPLOSION_POWER = 16;
const FOLLOW_SPEED = 3;

class StreetCop implements Watcher, PitCop {
  readonly conflict = new TrafficConflict();
  car!: Vehicle;
  slot = 0;
  mode: CopMode = 'patrol';
  path = 0;
  s = 0;
  seg = 0;
  next = -1;
  borrowed = false;
  onRail = false;
  direct = false;
  radioAim = false;
  grassPursuit = false;
  lostT = 0;
  roadOk = false;
  roadX = 0;
  roadZ = 0;
  seenAge = Infinity;
  stuckT = 0;
  jamT = 0;
  queueRecovery = false;
  reverseT = 0;
  escapeT = 0;
  escapeSide = 0;
  rearTime = 0;
  rearYield = false;
  readonly shove = new StreetShove();
  readonly threePoint = new ThreePointTurn();
  turnSide = 0;
  turnHeading = 0;
  turnScan = 0;
  rebindT = 0;
  offset = 0;
  passing = false;
  squeezing = false;
  // Keep the bypass line fixed while the car turns around the queue.
  passAngle = NaN;
  aimX = 0;
  aimZ = 0;
  predicting = false;
  passLine = 0;
  passEntry = 0;
  want = 0;
  desire = 0;
  wallScan = 0;
  wallLimit = Infinity;
  wallSteer = 0;
  grip = 1;
  bend = 0;
  bendDistance = Infinity;
  fieldSeq = -1;
  pitCd = 0;
  pitRoll = 0;
  pitWind = 0;
  pitArmed = false;
  pitReady = false;
  boxing = false;
  warnT = 0;
  warnHorn = false;
  cls!: CopClass;
  capScale = 1;
  trailPhase = 0;
  trailRate = 0;
  close = true;
  rankD = 0;
}

export class StreetPolice {
  readonly stats: StreetPoliceStats = { spawned: 0, despawned: 0, recycled: 0, reverses: 0, destroyed: 0 };
  readonly sense: StreetSense;
  readonly headOn: Vehicle[] = [];
  readonly classes: CopClasses;
  get topCap(): number { return CONFIG.VEHICLES.interceptor.maxSpeed; }

  private graph: StreetLaneGraph;
  private paths: readonly StreetPath[];
  private field: StreetRouteField;
  private readonly hitWorld: WorldHit;
  private readonly walls: StreetWallSight;
  private readonly turnaround: StreetTurnaround;
  private readonly containment = new StreetContainment();
  private readonly list: StreetCop[] = [];
  private readonly states = new Map<Vehicle, StreetCop>();
  private readonly free: StreetCop[] = [];
  private readonly neighbors: Vehicle[] = [];
  private readonly probe = new THREE.Vector2();
  private readonly probeN = new THREE.Vector2();
  private readonly gapLo = new Float64Array(GAP_CARS);
  private readonly gapHi = new Float64Array(GAP_CARS);
  private readonly queue = new Float64Array(QUEUE_CAP);
  private queued = 0;
  private spawnTimer = 0;
  private routeAge = 0;
  private routeLook = 0;
  private routeFrame?: number;
  private hot = false;
  private searchSplit: { unit: StreetCop; approach: number; exit: number } | null = null;
  private railAimDistance = 0;
  private playerTop = 0;
  private readonly controls = { steer: 0, throttle: 0, brake: 0, reverseThrottle: 1, handbrake: false };
  private readonly terrain = { offroad: 0 };
  private readonly aim: AimPoint = { x: 0, z: 0 };
  private readonly tacticAim: AimPoint = { x: 0, z: 0 };
  private interceptPath = -1;
  private readonly hit: PathHit = { path: 0, s: 0, dist: 0, seg: 0 };
  private readonly scan: ConsolidatedScan = {
    gap: Infinity, blocker: null, reach: 0,
    laneGapLeft: Infinity, laneGapRight: Infinity, rearGap: Infinity, exitClear: true, boxClear: true,
  };

  private readonly foot: FootPursuit;

  constructor(private readonly deps: StreetPoliceDeps) {
    this.foot = new FootPursuit(deps.city, (car, ride, ctx) => this.changeCar(car, ride, ctx));
    this.graph = deps.graph;
    this.paths = deps.graph.paths;
    this.classes = buildCopClasses();
    this.field = new StreetRouteField(deps.graph, this.classes.medium.pursuitSpec);
    this.hitWorld = new WorldHit(deps.city, true);
    this.walls = new StreetWallSight(deps.city);
    this.turnaround = new StreetTurnaround(deps.city);
    this.sense = new StreetSense(deps.city);
  }

  useGraph(graph = this.deps.graph): void {
    if (graph === this.graph) return;
    this.graph = graph;
    this.paths = graph.paths;
    this.field = new StreetRouteField(graph, this.classes.medium.pursuitSpec);
    this.searchSplit = null;
    this.interceptPath = -1;
    this.routeLook = 0;
    for (const sc of this.list) {
      sc.turnSide = 0;
      sc.threePoint.cancel();
      sc.onRail = sc.roadOk = false;
      sc.next = -1;
      sc.rebindT = 0;
      this.rebind(sc, 0);
    }
  }

  get leadState(): PoliceState | null {
    let best: PoliceState | null = null;
    for (const sc of this.list) {
      const state = sc.boxing ? 'box-in' : sc.pitArmed ? 'pit' : sc.mode;
      if (best === null || HUD_PRIORITY[state] > HUD_PRIORITY[best]) best = state;
    }
    return best;
  }

  addSightLines(lines: SightLines, px: number, pz: number, y: number): void {
    for (const sc of this.list) {
      if (!sc.car.alive || (sc.mode !== 'chase' && sc.mode !== 'search')) continue;
      const { x, y: z } = sc.car.pos;
      if (sc.seenAge === 0) lines.add(x, z, px, pz, y, 'sight');
      else if (!this.sense.trailCold()) lines.add(x, z, this.sense.anchor.x, this.sense.anchor.y, y, 'radio');
      const dx = sc.aimX - x, dz = sc.aimZ - z;
      const side = sc.car.radius / Math.max(1, Math.hypot(dx, dz));
      lines.add(x + dz * side, z - dx * side, sc.aimX, sc.aimZ, y,
        sc.predicting && !sc.passing ? 'prediction' : 'following');
    }
  }

  seesPlayer(): boolean { return this.foot.seesPlayer || this.sense.seesPlayer(this.list) || this.deps.air?.hasLock() === true; }
  hasContact(): boolean { return this.foot.seesPlayer || this.sense.hasContact(); }
  trailCold(): boolean { return this.sense.trailCold(); }
  trailProgress(): number { return this.sense.trailProgress(); }
  report(x: number, z: number): void { this.sense.report(x, z); }
  bustPressure(x: number, z: number, radius: number): number { return this.sense.bustPressure(this.list, x, z, radius); }

  witnessCrime(x: number, z: number, radius: number = CONFIG.COP_PATROL_DETECT): boolean {
    return this.sense.witnessCrime(this.list, x, z, radius);
  }

  clear(): void {
    this.foot.clear(this.deps.scene);
    for (const sc of this.list) {
      sc.car.dispose(this.deps.scene);
      this.free.push(sc);
    }
    this.list.length = 0;
    this.states.clear();
    this.deps.cops.length = 0;
    this.queued = 0;
    this.spawnTimer = 0;
    this.routeAge = 0;
    this.routeLook = 0;
    this.routeFrame = undefined;
    this.hot = false;
    this.searchSplit = null;
    this.field.invalidate();
    this.interceptPath = -1;
    this.containment.front = undefined;
    this.headOn.length = 0;
    this.sense.reset();
    this.deps.pit?.reset();
    this.deps.air?.reset();
  }

  update(dt: number, ctx: PoliceContext): void {
    const heat = ctx.heat;
    this.headOn.length = 0;
    this.playerTop = ctx.playerBaseTop;
    if (heat === 0 && ctx.patrol !== true) {
      if (this.list.length > 0) this.clear();
      return;
    }
    if (heat > 0) this.hot = true;
    else if (this.hot) {
      this.hot = false;
      this.sense.anchorAge = Infinity;
      this.queued = 0;
    }
    this.sense.perceive(dt, this.list, ctx.player, heat, ctx.onFoot === true, ctx.hidden === true);
    this.foot.update(dt, ctx, this.deps.cops, this.deps.scene);
    if (this.foot.seesPlayer) this.sense.report(ctx.player.pos.x, ctx.player.pos.y);
    this.deps.air?.tick(dt, ctx, heat, this.sense, this.deps.esc());
    this.deps.pit?.tick(dt, ctx.player);
    this.route(dt, heat, ctx.frameTime);
    this.spawnTick(dt, ctx, heat);
    this.containment.update(this.list, ctx, this.deps.esc());
    this.splitSearch(heat);
    this.stepAll(dt, ctx, heat);
    if (heat < 1 || ctx.onFoot === true) return;
    for (const sc of this.list) if (sc.car.alive && isHeadOn(sc.car, ctx.player)) this.headOn.push(sc.car);
  }

  private splitSearch(heat: number): void {
    const { anchorAge, observedVelocity } = this.sense;
    if (heat < 1 || anchorAge === 0 || this.sense.trailCold()) {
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

  private route(dt: number, heat: number, frameTime?: number): void {
    if (heat < 1 || this.sense.trailCold()) {
      this.field.invalidate();
      return;
    }
    this.routeAge += dt;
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
    const { anchor } = this.sense;
    const velocity = this.sense.observedVelocity;
    const speed = velocity.length();
    const moving = speed > ROUTE_HEADING_SPEED;
    const hx = moving ? velocity.x / speed : 0, hz = moving ? velocity.y / speed : 0;
    const lead = moving && this.sense.anchorAge === 0 ? Math.min(32, speed * 0.7) : 0;
    const graph = this.graph, y = this.sense.observedY;
    this.interceptPath = -1;
    if (lead && nearestOnPaths(graph, anchor.x + hx * lead, anchor.y + hz * lead, true, ROUTE_SNAP_M, hx, hz, this.hit, y)) {
      this.interceptPath = this.hit.path;
    } else if (!nearestOnPaths(graph, anchor.x, anchor.y, true, ROUTE_SNAP_M, hx, hz, this.hit, y) &&
      (!moving || !nearestOnPaths(graph, anchor.x, anchor.y, true, ROUTE_SNAP_M, 0, 0, this.hit, y))) return;
    if (this.field.valid && this.hit.path === this.field.target && this.routeAge < ROUTE_EVERY_S) return;
    this.routeFrame = frameTime;
    this.field.build(this.hit.path, this.hit.s, ROUTE_BUDGET_MS);
    this.routeAge = 0;
  }

  private spawnTick(dt: number, ctx: PoliceContext, heat: number): void {
    const esc = this.deps.esc();
    const trailHot = !this.sense.trailCold();
    const extra = trailHot ? Math.floor(esc.extraUnits * clamp((heat - 1) / (CONFIG.COP_EXTRA_FULL_HEAT - 1), 0, 1)) : 0;
    const wanted = heat < 1 ? CONFIG.COP_PATROL_UNITS : clamp(Math.floor(heat * HEAT_UNITS_GAIN) + extra, MIN_WANTED, esc.units);
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.list.length < wanted) {
      this.spawnNear(ctx, heat);
      this.spawnTimer = Math.max(SPAWN_MIN_S, SPAWN_BASE_S - heat * SPAWN_PER_HEAT_S);
    }
    for (let i = this.queued - 1; i >= 0; i--) {
      this.queue[i] -= dt;
      if (this.queue[i] > 0) continue;
      if (this.list.length < wanted) this.spawnNear(ctx, heat);
      this.queue[i] = this.queue[--this.queued]!;
    }
  }

  private spawnNear(ctx: PoliceContext, heat: number): boolean {
    if (this.list.length >= this.deps.esc().units) return false;
    const { anchor } = this.sense;
    const player = ctx.player;
    const far = CONFIG.DESPAWN - CONFIG.COP_SPAWN_MARGIN;
    const moving = player.vel.lengthSq() > ROUTE_HEADING_SPEED ** 2;
    const hx = moving ? player.vel.x : Math.sin(player.angle), hz = moving ? player.vel.y : Math.cos(player.angle);
    const hl = Math.hypot(hx, hz) || 1;
    const behind = Math.atan2(hz, hx) + Math.acos(CONFIG.COP_SPAWN_AHEAD_COS);
    const arc = TAU - 2 * Math.acos(CONFIG.COP_SPAWN_AHEAD_COS);
    for (let attempt = 0; attempt < CONFIG.COP_SPAWN_TRIES; attempt++) {
      const ang = heat >= 1 ? behind + Math.random() * arc : Math.random() * TAU;
      const dist = lerp(CONFIG.SPAWN_MIN, CONFIG.SPAWN_MAX, Math.random());
      const rx = anchor.x + Math.cos(ang) * dist, rz = anchor.y + Math.sin(ang) * dist;
      if (!nearestOnPaths(this.graph, rx, rz, true, SPAWN_SNAP_M, 0, 0, this.hit)) continue;
      const lane = this.paths[this.hit.path]!;
      if (lane.terminal || lane.portalBound) continue;
      const k = this.hit.seg, span = lane.cum[k + 1]! - lane.cum[k]!;
      const u = span > 0 ? (this.hit.s - lane.cum[k]!) / span : 0;
      const x = lane.xs[k]! + (lane.xs[k + 1]! - lane.xs[k]!) * u, z = lane.zs[k]! + (lane.zs[k + 1]! - lane.zs[k]!) * u;
      const dpc = Math.hypot(x - player.pos.x, z - player.pos.y);
      if (dpc > far || dpc < CONFIG.SPAWN_MIN) continue;
      if (heat >= 1 && dpc < CONFIG.COP_SPAWN_AHEAD_FAR && inSpawnCone(x, z, player.pos.x, player.pos.y, hx / hl, hz / hl)) continue;
      const y = lerp(lane.ys[k]!, lane.ys[k + 1]!, u);
      if (!this.deps.hidden(x, z, HIDDEN_R, y) || this.crowded(ctx, x, z)) continue;
      this.makeCop(x, z, lane, this.hit.s, k, heat);
      return true;
    }
    return false;
  }

  private crowded(ctx: PoliceContext, x: number, z: number): boolean {
    if (!ctx.forEachVehicleInto) return false;
    this.neighbors.length = 0;
    ctx.forEachVehicleInto(x, z, this.neighbors, SPAWN_CLEAR_M);
    return this.neighbors.length > 0;
  }

  private makeCop(x: number, z: number, lane: StreetPath, s: number, seg: number, heat: number): void {
    const { pool, scene, vehicleFactory } = this.deps;
    const cls = heat >= 1 ? pickCopClass(this.classes, (this.deps.classRoll ?? Math.random)(), this.playerTop, heat) : this.classes.medium;
    const spec = heat >= 1 ? cls.pursuitSpec : cls.patrolSpec;
    let car: Vehicle;
    let at = pool.length - 1;
    while (at >= 0 && pool[at]!.type !== cls.type) at--;
    if (at >= 0) {
      car = pool[at]!;
      pool[at] = pool[pool.length - 1]!;
      pool.pop();
      car.spec = spec;
      car.respawn();
    } else {
      car = new Vehicle('police', cls.type, COP_COLOR, { customSpec: spec, police: true, variant: variantFor(cls.type) });
      vehicleFactory.createMesh(car, scene);
    }
    car.kind = 'patrol';
    car.pos.set(x, z);
    car.angle = lane.angle[seg]!;
    if (this.graph !== this.deps.graph) updateVehicleSupport(car);
    car.stun = 0;
    car.contact = 0;
    car.pursuing = false;
    car.fireTimer = -1;
    const sc = this.free.pop() ?? new StreetCop();
    sc.conflict.reset();
    sc.car = car;
    sc.shove.reset(car);
    sc.borrowed = false;
    sc.queueRecovery = false;
    sc.escapeT = 0;
    sc.rearTime = 0;
    sc.rearYield = false;
    sc.turnSide = 0;
    sc.threePoint.cancel();
    sc.turnScan = 0;
    sc.boxing = false;
    sc.escapeSide = 0;
    sc.wallScan = 0;
    sc.grassPursuit = false;
    sc.lostT = 0;
    sc.roadOk = false;
    sc.wallLimit = Infinity;
    sc.grip = 1;
    sc.slot = this.list.length;
    sc.mode = heat >= 1 ? 'chase' : 'patrol';
    sc.direct = false;
    sc.seenAge = Infinity;
    sc.stuckT = 0; sc.jamT = 0; sc.reverseT = 0; sc.rebindT = 0; sc.offset = 0; sc.passing = false; sc.passAngle = NaN;
    sc.pitCd = 0; sc.pitRoll = 0; sc.pitWind = 0; sc.pitArmed = false; sc.warnT = 0; sc.warnHorn = false;
    sc.cls = cls;
    sc.capScale = lerp(cls.capMin, cls.capMax, Math.random());
    sc.trailPhase = Math.random() * TAU;
    sc.trailRate = lerp(cls.driftMin, cls.driftMax, Math.random());
    sc.close = true;
    this.list.push(sc);
    this.states.set(car, sc);
    this.deps.cops.push(car);
    this.bind(sc, lane.id, s, seg);
    car.syncMesh(vehicleFactory.lampMatTail, vehicleFactory.lampMatBrake);
    this.stats.spawned++;
  }

  private changeCar(car: Vehicle, ride: Vehicle, ctx: PoliceContext): void {
    const sc = this.states.get(car);
    const index = this.deps.cops.indexOf(car);
    if (!sc || index < 0 || !ctx.traffic) return;
    ctx.traffic.extractCar(ride);
    flashSiren(car, 0, false);
    if (!sc.borrowed) car.temporaryPolice = true;
    car.pursuing = false;
    car.kind = '';
    car.role = 'traffic';
    car.parked = true;
    ctx.traffic.list().push(car);

    ride.role = 'police';
    ride.mesh.visible = true;
    ride.kind = 'patrol';
    ride.speed = 0;
    ride.vel.set(0, 0);
    ride.stopped = false;
    ride.justStolen = false;
    sc.shove.reset(car);
    this.states.delete(car);
    this.states.set(ride, sc);
    this.deps.cops[index] = ride;
    sc.conflict.reset();
    sc.car = ride;
    sc.borrowed = true;
    sc.onRail = false;
    sc.rebindT = sc.stuckT = sc.jamT = sc.reverseT = sc.escapeT = 0;
    sc.turnSide = 0;
    sc.threePoint.cancel();
    sc.queueRecovery = sc.passing = false;
  }

  private unlist(sc: StreetCop): void {
    if (this.searchSplit?.unit === sc) this.searchSplit = null;
    const last = this.list.pop()!;
    if (last !== sc) { this.list[sc.slot] = last; last.slot = sc.slot; }
    this.states.delete(sc.car);
    this.free.push(sc);
    const { cops } = this.deps;
    const i = cops.indexOf(sc.car);
    if (i < 0) return;
    cops[i] = cops[cops.length - 1]!;
    cops.pop();
  }

  private stow(sc: StreetCop): void {
    const c = sc.car;
    this.unlist(sc);
    if (sc.borrowed || this.deps.pool.length >= CONFIG.MAX_POLICE_HARD) { c.dispose(this.deps.scene); return; }
    c.mesh.visible = false;
    flashSiren(c, 0, false);
    this.deps.pool.push(c);
  }

  private destroy(sc: StreetCop): void {
    const c = sc.car;
    this.deps.graphics.explosion(c.pos.x, c.pos.y, EXPLOSION_COLOR, EXPLOSION_POWER);
    this.deps.audio.explosion();
    this.unlist(sc);
    c.dispose(this.deps.scene);
    this.stats.destroyed++;
    if (this.queued < QUEUE_CAP) this.queue[this.queued++] = CONFIG.COP_RESPAWN;
  }

  private stepAll(dt: number, ctx: PoliceContext, heat: number): void {
    const player = ctx.player;
    let over = 0;
    if (heat < 1) over = this.list.length - CONFIG.COP_PATROL_UNITS;
    this.assignClose(heat, player);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const sc = this.list[i]!;
      const c = sc.car;
      if (!c.alive) { this.destroy(sc); continue; }
      const dx = c.pos.x - player.pos.x, dz = c.pos.y - player.pos.y;
      const d2 = dx * dx + dz * dz;
      const cull = over > 0 && d2 > CONFIG.RUSH_CULL_DIST * CONFIG.RUSH_CULL_DIST;
      if (cull) over--;
      if (cull || d2 > CONFIG.DESPAWN * CONFIG.DESPAWN) {
        this.stats.despawned++;
        this.stow(sc);
        continue;
      }
      if (this.foot.parked.has(c)) {
        c.speed = 0;
        c.vel.set(0, 0);
        continue;
      }
      if (this.stepCop(sc, dt, ctx, heat, Math.sqrt(d2))) this.stow(sc);
    }
  }

  private assignClose(heat: number, player: Vehicle): void {
    const list = this.list;
    if (heat < CONFIG.COP_CLOSE_HEAT) {
      for (const sc of list) sc.close = true;
      return;
    }
    const front = this.containment.front;
    for (const sc of list) {
      const c = sc.car;
      if (!c.alive || sc.mode !== 'chase' || sc === front) { sc.rankD = Infinity; continue; }
      sc.rankD = Math.hypot(c.pos.x - player.pos.x, c.pos.y - player.pos.y) - (sc.close ? CONFIG.COP_CLOSE_STICKY_M : 0);
    }
    for (const sc of list) {
      let nearer = 0;
      for (const other of list) if (other.rankD < sc.rankD) nearer++;
      sc.close = nearer < CONFIG.COP_CLOSE_UNITS;
    }
  }

  private chaseCap(sc: StreetCop): number {
    const top = sc.car.spec.maxSpeed;
    return this.playerTop > 0 ? Math.min(top, this.playerTop * sc.capScale) : top;
  }

  private trail(sc: StreetCop, vPlayer: number): number {
    const base = lerp(sc.cls.trailMin, sc.cls.trailMax, 0.5 + 0.5 * Math.sin(sc.trailPhase));
    const scaled = HOLD_M + (base - HOLD_M) * clamp(vPlayer / CONFIG.COP_TRAIL_FULL_SPEED, 0, 1);
    return sc.close ? scaled : Math.max(scaled, CONFIG.COP_CLOSE_M + CONFIG.COP_CLOSE_PAD_M);
  }

  private stepCop(sc: StreetCop, dt: number, ctx: PoliceContext, heat: number, dist: number): boolean {
    const c = sc.car;
    sc.trailPhase += dt * sc.trailRate;
    if (c.stun > 0) c.stun -= dt;
    this.pickMode(sc, dt, heat);
    if (!sc.borrowed) c.spec = sc.mode === 'patrol' ? sc.cls.patrolSpec : sc.cls.pursuitSpec;
    sc.escapeT = Math.max(0, sc.escapeT - dt);
    c.pursuing = sc.mode === 'chase';
    this.trackRearContact(sc, dt, ctx);
    this.pickTurnaround(sc, dt, ctx);
    this.pickDirect(sc, dist, ctx);
    if (!sc.turnSide && !sc.onRail && !sc.direct && !sc.queueRecovery && sc.mode !== 'reverse' && sc.escapeT <= 0) this.rebind(sc, dt);
    else if (sc.onRail && this.rerouteDue(sc)) this.chooseNext(sc);
    this.plan(sc, dt, ctx, dist);
    if (sc.mode === 'chase' && !sc.turnSide && ctx.forEachVehicleInto && sc.want > 0) {
      sc.want = Math.min(sc.want, sc.conflict.speedLimit(c, this.neighbors, ctx, sc.want));
    } else sc.conflict.reset();
    sc.aimX = this.aim.x;
    sc.aimZ = this.aim.z;
    const stop = this.patrolStop(sc);
    if (stop < Infinity) sc.want = Math.min(sc.want, stopProfile(stop - 0.1, c.spec.brake));
    if (c.stun > 0) sc.want = 0;
    const recycle = !sc.turnSide && this.track(sc, dt);
    if (sc.mode === 'reverse' && sc.desire > 0) this.planReverse(sc, ctx);
    this.move(sc, dt);
    this.deps.pit?.step(sc, dt, ctx.player, heat, this.deps.esc(), sc.mode === 'chase' && sc.pitReady);
    this.finish(sc, dt, ctx, heat, dist);
    if (sc.onRail) this.follow(sc, dt);
    return recycle;
  }

  private trackRearContact(sc: StreetCop, dt: number, ctx: PoliceContext): void {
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

  private pickTurnaround(sc: StreetCop, dt: number, ctx: PoliceContext): void {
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

  private patrolStop(sc: StreetCop): number {
    const signals = this.graph === this.deps.graph ? this.deps.signals : undefined;
    if (!signals || sc.mode !== 'patrol' || !sc.onRail || sc.next < 0) return Infinity;
    const remaining = this.paths[sc.path]!.length - sc.s - sc.car.halfLen;
    signals.demand(sc.path, remaining);
    if (remaining < STREET_STOP_MARGIN - 0.00001 || signals.color(sc.path) === 'green') return Infinity;
    sc.jamT = 0;
    sc.stuckT = 0;
    return remaining - STREET_STOP_MARGIN;
  }

  private pickMode(sc: StreetCop, dt: number, heat: number): void {
    if (sc.reverseT > 0 || sc.mode === 'reverse') {
      sc.reverseT -= dt;
      if (sc.reverseT > 0) { sc.mode = 'reverse'; return; }
      sc.onRail = false;
      sc.rebindT = 0;
      sc.wallScan = 0;
      if (!sc.queueRecovery) sc.escapeT = ESCAPE_S;
    }
    if (heat < 1) { sc.mode = 'patrol'; return; }
    const sense = this.sense;
    sc.mode = sc.seenAge < SEEN_AGE || sense.anchorAge < CONFIG.COP_MEMORY ? 'chase' : sense.trailCold() ? 'patrol' : 'search';
  }

  private pickDirect(sc: StreetCop, dist: number, ctx: PoliceContext): void {
    const c = sc.car, city = this.deps.city, sense = this.sense;
    sc.radioAim = sc.seenAge !== 0 && sense.observedY !== undefined && sense.anchorAge < CONFIG.COP_MEMORY
      && Math.abs(c.roadY - sense.observedY) < VERT_GATE && !city.isOnRoad(sense.anchor.x, sense.anchor.y, 0);
    if (sc.radioAim) dist = c.pos.distanceTo(sense.anchor);
    sc.direct = !sc.turnSide && sc.rearTime <= 0 && sc.escapeT <= 0 && sc.mode === 'chase' && (sc.seenAge === 0 || sc.radioAim)
      && (dist < (sc.direct ? DIRECT_EXIT : DIRECT_ENTER) ||
        (sc.seenAge === 0 && !c.onViaduct && dist <= CONFIG.COP_VIEW &&
          (ctx.player.pos.x - c.pos.x) * Math.sin(c.angle) + (ctx.player.pos.y - c.pos.y) * Math.cos(c.angle) > dist * 0.9));
    if (!sc.direct) { sc.grassPursuit = false; return; }
    this.predictAim(sc, dist, ctx);
    const contact = sc.radioAim ? sense.anchor : ctx.player.pos;
    const leavingRoad = !city.isOnRoad(contact.x, contact.y, 0) && !city.isOnRoad(this.aim.x, this.aim.z, 0);
    const crossingGrass = leavingRoad || sc.grassPursuit || !city.isOnRoad(c.pos.x, c.pos.y, 0);
    let onGrass = false;

    const dx = this.aim.x - c.pos.x, dz = this.aim.z - c.pos.y;
    const radius = c.spec.wid * 0.5;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 2));
    if (c.onPlaceRoad && dist < DIRECT_ENTER) {
      onGrass = !city.isOnRoad(c.pos.x + dx / 2, c.pos.y + dz / 2, 0);
      if (onGrass && !crossingGrass) { sc.grassPursuit = false; sc.direct = false; return; }
    } else {
      for (let i = 1; i <= steps; i++) {
        const x = c.pos.x + dx * i / steps, z = c.pos.y + dz * i / steps;
        const road = city.isOnRoad(x, z, 0);
        onGrass ||= !road;
        if (!crossingGrass && !road) { sc.grassPursuit = false; sc.direct = false; return; }
      }
    }
    if (!c.onViaduct && !this.walls.clearPath(c, this.aim.x, this.aim.z, radius, false, steps)) {
      sc.grassPursuit = false;
      sc.direct = false;
      return;
    }
    sc.grassPursuit = crossingGrass && onGrass;
    sc.onRail = false;
  }

  private predictAim(sc: StreetCop, dist: number, ctx: PoliceContext): void {
    const player = ctx.player;
    const pos = sc.radioAim ? this.sense.anchor : player.pos;
    const velocity = sc.radioAim ? this.sense.observedVelocity : player.vel;
    const drifting = !sc.radioAim && !ctx.onFoot && (player.drifting || player.driftSpinT > 0);
    const lead = drifting ? 0 : clamp(dist / Math.max(Math.abs(sc.car.speed), 10), 0, LEAD_MAX_S);
    this.aim.x = pos.x + velocity.x * lead;
    this.aim.z = pos.y + velocity.y * lead;
    if (!sc.radioAim && !ctx.onFoot) leadTurn(player, lead, this.aim);
    sc.predicting = lead > 0 && velocity.lengthSq() > 0;
  }

  private rerouteDue(sc: StreetCop): boolean {
    return sc.fieldSeq !== this.field.seq && this.routed(sc);
  }

  private routed(sc: StreetCop): boolean {
    if (!this.field.valid || (sc.mode !== 'chase' && sc.mode !== 'search')) return false;
    if (sc.mode !== 'search') return true;
    return sc.path !== this.field.target || Math.abs(sc.s - this.field.targetS) >= WANDER_M;
  }

  private chooseNext(sc: StreetCop): void {
    const path = this.paths[sc.path]!;
    const routed = this.routed(sc);
    sc.fieldSeq = routed ? this.field.seq : -1;
    const split = this.searchSplit;
    if (split?.unit === sc && split.approach === path.id && path.succ.includes(split.exit)) {
      sc.next = split.exit;
      return;
    }
    if (routed) {
      if (path.id === this.field.target && path.succ.length && this.sense.observedVelocity.lengthSq() > 0) {
        const velocity = this.sense.observedVelocity;
        let best = -Infinity;
        for (const id of path.succ) {
          const exit = this.paths[id]!, k = exit.fx.length - 1;
          const score = exit.fx[k]! * velocity.x + exit.fz[k]! * velocity.y;
          if (score > best) { best = score; sc.next = id; }
        }
        return;
      }
      const n = path.id === this.field.target ? -1 : this.field.next(path.id);
      if (n >= 0) { sc.next = n; return; }
    }
    const prefer = path.prefer;
    sc.next = prefer.length === 0 ? -1 : prefer.length === 1 ? prefer[0]! : prefer[Math.floor(Math.random() * prefer.length)]!;
  }

  private bind(sc: StreetCop, path: number, s: number, seg: number): void {
    const lane = this.paths[path]!;
    sc.path = path;
    sc.s = s;
    sc.seg = seg;
    sc.onRail = true;
    this.chooseNext(sc);
    sc.car.dir = nearestDir(lane.fx[seg]!, lane.fz[seg]!);
    sc.car.lane = 0;
  }

  private rebind(sc: StreetCop, dt: number): void {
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
    if (!nearestOnPaths(this.graph, c.pos.x, c.pos.y, true, REBIND_M, Math.sin(c.angle), Math.cos(c.angle), this.hit, c.roadY)) return;
    const path = this.paths[this.hit.path]!, k = this.hit.seg;
    const u = clamp((this.hit.s - path.cum[k]!) / (path.cum[k + 1]! - path.cum[k]! || 1), 0, 1);
    if (!c.onViaduct && !this.walls.clearPath(c, lerp(path.xs[k]!, path.xs[k + 1]!, u),
      lerp(path.zs[k]!, path.zs[k + 1]!, u), c.spec.wid / 2)) return;
    this.bind(sc, this.hit.path, this.hit.s, this.hit.seg);
  }

  private plan(sc: StreetCop, dt: number, ctx: PoliceContext, dist: number): void {
    const c = sc.car;
    const player = ctx.player;
    sc.shove?.beginFrame(c, dt);
    const wasBoxing = sc.boxing;
    sc.boxing = false;
    sc.pitReady = false;
    if (sc.mode === 'reverse') {
      this.planReverse(sc, ctx);
      return;
    }
    if (sc.turnSide) {
      const heading = c.angle + (c.speed > TURNAROUND_STEER_SPEED ? 0 : sc.turnSide * Math.PI / 2);
      this.aim.x = c.pos.x + Math.sin(heading) * 8;
      this.aim.z = c.pos.y + Math.cos(heading) * 8;
      sc.predicting = false;
      sc.passing = false;
      sc.offset = 0;
      sc.want = sc.desire = sc.threePoint.active ? sc.threePoint.speed : TURNAROUND_SPEED;
      this.scan.blocker = null;
      return;
    }
    if (sc.escapeT > 0 || (sc.rearYield && !sc.onRail)) {
      sc.predicting = false;
      sc.want = sc.rearYield ? REAR_YIELD_SPEED : REVERSE_SPEED;
      this.aim.x = c.pos.x + Math.sin(c.angle) * 8;
      this.aim.z = c.pos.y + Math.cos(c.angle) * 8;
    } else if (sc.direct) {
      if (sc.radioAim) dist = c.pos.distanceTo(this.sense.anchor);
      this.predictAim(sc, dist, ctx);
      const cap = this.chaseCap(sc);
      if (c.type === 'swat' && !ctx.onFoot && !ctx.hidden && !sc.radioAim) {
        sc.want = cap;
      } else {
        const vPlayer = (sc.radioAim ? this.sense.observedVelocity : player.vel).length();
        sc.want = ctx.onFoot && dist < HOLD_M ? 0 : clamp(vPlayer + (dist - this.trail(sc, vPlayer)) * HOLD_GAIN, 0, cap);
      }
    } else if (sc.onRail) {
      sc.predicting = sc.mode === 'chase' && this.field.valid && this.field.target === this.interceptPath
        && Number.isFinite(this.field.cost[sc.path]) && this.sense.observedVelocity.lengthSq() > 0 && this.sense.anchorAge < 1;
      sc.want = this.railSpeed(sc);
      const look = LOOK_BASE + LOOK_PER_MPS * Math.abs(c.speed);
      this.aimRail(sc, look);
      if (!c.onViaduct && sc.next >= 0 && this.railAimDistance > this.paths[sc.path]!.length - sc.s &&
        !this.walls.clearPath(c, this.aim.x, this.aim.z, c.spec.wid / 2, true)) this.aimRail(sc, Math.min(look, LOOK_BASE));
    } else {
      sc.predicting = false;
      this.offRailAim(sc);
      sc.want = OFFRAIL_SPEED;
    }
    if (sc.rearTime > 0) sc.want = Math.min(sc.want, sc.rearYield ? REAR_YIELD_SPEED : REAR_TURN_SPEED - 1);
    sc.desire = sc.want;
    this.limitByLeader(sc, dt, ctx);
    const leader = this.scan.blocker;
    if (leader && ctx.forEachVehicleInto && sc.mode === 'chase' && !sc.passing && !sc.squeezing && !sc.queueRecovery &&
      !sc.rearTime && !sc.escapeT && !ctx.hidden && !ctx.onFoot && sc.desire > STUCK_WANT && this.scan.gap <= GAP_ENTRY_MIN &&
      sc.shove?.tryPush(c, leader, this.neighbors, this.walls, this.deps.city, dt)) {
      sc.want = sc.desire = SHOVE_SPEED;
      this.aim.x = c.pos.x + Math.sin(c.angle) * 5;
      this.aim.z = c.pos.y + Math.cos(c.angle) * 5;
      return;
    }
    if (!sc.onRail && sc.passing) {
      const dx = Math.sin(sc.passAngle), dz = Math.cos(sc.passAngle);
      const lateral = sc.passLine + sc.offset + dz * c.pos.x - dx * c.pos.y;
      const entry = sc.passEntry * 0.5;
      this.aim.x = c.pos.x + dx * entry - dz * lateral;
      this.aim.z = c.pos.y + dz * entry + dx * lateral;
    } else if (!sc.queueRecovery) {
      sc.passAngle = NaN;
    }
    if (sc.direct && !sc.radioAim && !sc.passing && !sc.squeezing && !ctx.onFoot && !ctx.hidden && c.stun <= 0) {
      this.planTactic(sc, ctx, wasBoxing);
    }
    const blocker = this.scan.blocker;
    const roomToTurn = !blocker || this.scan.gap > 1 ||
      Math.abs((blocker.pos.x - c.pos.x) * Math.cos(c.angle) - (blocker.pos.y - c.pos.y) * Math.sin(c.angle))
        > (blocker.spec.wid + c.spec.wid) * 0.5;
    const clearPass = sc.passing && roomToTurn && clearVehiclePath(c, this.neighbors, this.aim.x, this.aim.z, sc.direct);
    if (clearPass || sc.direct) {
      const x = this.aim.x - c.pos.x, z = this.aim.z - c.pos.y;
      const lateral = Math.abs(x * Math.cos(c.angle) - z * Math.sin(c.angle));
      const behind = x * Math.sin(c.angle) + z * Math.cos(c.angle) < 0;
      const curvature = behind ? Math.tan(c.spec.steerMax) / c.wheelbase : 2 * lateral / Math.max(1, x * x + z * z);
      sc.want = Math.min(clearPass ? sc.desire : sc.want, turnSpeedFor(1 / Math.max(MIN_CURV, curvature), c.spec.maxLateralG));
    }
    if (ctx.forEachVehicleInto && sc.mode === 'chase' && Math.abs(c.speed) < STUCK_WANT) {
      const lead = 1 + c.speed * c.speed / (2 * c.spec.brake);
      this.probe.set(c.pos.x + Math.sin(c.angle) * lead / 2, c.pos.y + Math.cos(c.angle) * lead / 2);
      for (const other of this.neighbors) {
        if (other.role !== 'traffic' || !other.alive || Math.abs(c.roadY - other.roadY) > VERT_GATE) continue;
        const reach = c.halfLen + other.halfLen + lead + 1;
        if (c.pos.distanceToSquared(other.pos) > reach * reach) continue;
        if (!checkOBBCollision(this.probe, c.halfLen + lead / 2, c.spec.wid / 2, c.angle,
          other.pos, other.halfLen, other.spec.wid / 2, other.angle).collide) continue;
        this.scan.blocker = other;
        sc.want = 0;
        break;
      }
    }
  }

  private planTactic(sc: StreetCop, ctx: PoliceContext, wasBoxing: boolean): void {
    const player = ctx.player, c = sc.car;
    const fx = Math.sin(player.angle), fz = Math.cos(player.angle);
    const aim = this.tacticAim;
    if (this.containment.front === sc) {
      const along = (c.pos.x - player.pos.x) * fx + (c.pos.y - player.pos.y) * fz;
      const lead = Math.max(12, along + 6);
      aim.x = player.pos.x + fx * lead;
      aim.z = player.pos.y + fz * lead;
      if (!this.tacticPathClear(c, aim)) {
        this.containment.front = undefined;
        return;
      }
      sc.boxing = true;
      sc.predicting = false;
      sc.want = Math.min(sc.want, Math.max(CONFIG.COP_BOX_CRAWL, player.speed + (12 - along) * CONFIG.COP_BOX_CLOSE_GAIN));
      if (!wasBoxing && sc.warnT <= 0) {
        sc.warnT = CONFIG.COP_WARN_BOX;
        sc.warnHorn = true;
      }
    } else {
      const pit = this.deps.pit;
      if (!pit || !sc.cls.pit || !sc.close || this.containment.front || (this.scan.blocker && this.scan.blocker !== player)) return;
      const side = (c.pos.x - player.pos.x) * fz - (c.pos.y - player.pos.y) * fx >= 0 ? 1 : -1;
      let speed = pit.approach(sc, player, ctx.heat, aim, side);
      if (speed === undefined) return;
      if (!this.tacticPathClear(c, aim)) {
        if (sc.pitArmed) return;
        speed = pit.approach(sc, player, ctx.heat, aim, -side);
        if (speed === undefined || !this.tacticPathClear(c, aim)) return;
      }
      sc.want = clamp(speed, 0, c.spec.maxSpeed);
      sc.pitReady = true;
    }
    this.aim.x = aim.x;
    this.aim.z = aim.z;
  }

  private tacticPathClear(c: Vehicle, aim: AimPoint): boolean {
    return (c.onViaduct || this.walls.clearPath(c, aim.x, aim.z, c.spec.wid / 2)) &&
      this.deps.city.isOnRoad(aim.x, aim.z, 0) && clearVehiclePath(c, this.neighbors, aim.x, aim.z, true);
  }

  private planReverse(sc: StreetCop, ctx: PoliceContext): void {
    const c = sc.car, fx = Math.sin(c.angle), fz = Math.cos(c.angle);
    const scan = this.scan;
    this.neighbors.length = 0;
    ctx.forEachVehicleInto?.(c.pos.x, c.pos.y, this.neighbors, GAP_LOOK_MIN);
    scan.gap = Infinity;
    scan.blocker = null;
    scan.reach = GAP_LOOK_MIN;
    scan.rearGap = Infinity;
    scanVehicleGaps(this.neighbors, c, scan, fx, fz);
    let free = Math.min(scan.rearGap, REVERSE_CHECK_M);
    const radius = c.spec.wid / 2;
    for (let d = 0.5; d <= free; d += 0.5) {
      const back = c.halfLen - radius + d;
      const px = c.pos.x - fx * back, pz = c.pos.y - fz * back;
      if (!c.onViaduct && (this.walls.blocked(c, px, pz, radius) ||
        this.deps.city.collideSignals(this.probe.set(px, pz), radius, this.probeN) !== null)) { free = d - 0.5; break; }
    }
    if (sc.queueRecovery) {
      const dx = Math.sin(sc.passAngle), dz = Math.cos(sc.passAngle);
      this.aim.x = c.pos.x + dx * 8;
      this.aim.z = c.pos.y + dz * 8;
      scan.gap = Infinity;
      scanVehicleGaps(this.neighbors, c, scan, dx, dz);
      if (scan.gap >= GAP_ENTRY_MIN) sc.reverseT = 0;
    } else {
      this.aim.x = c.pos.x + 10 * (fx + fz * sc.escapeSide);
      this.aim.z = c.pos.y + 10 * (fz - fx * sc.escapeSide);
    }
    sc.want = -Math.min(REVERSE_SPEED, Math.sqrt(2 * c.spec.accel * Math.max(0, free - 0.3)));
    sc.desire = 0;
    sc.predicting = false;
    if (free <= 0.3 && c.speed >= -0.4) sc.reverseT = 0;
  }

  private railSpeed(sc: StreetCop): number {
    const c = sc.car;
    const path = this.paths[sc.path]!;
    const cap = sc.mode === 'chase' ? this.chaseCap(sc) : sc.mode === 'search' ? Math.min(SEARCH_SPEED, c.spec.maxSpeed) : Math.min(path.speedLimit * PATROL_SHARE, c.spec.maxSpeed);
    const chase = sc.mode === 'chase';
    sc.bend = 0;
    sc.bendDistance = Infinity;
    const g = c.spec.maxLateralG * (chase ? sc.grip : 1);
    const brake = 2 * (chase ? pursuitBrake(c, sc.grip) : c.spec.brake * CORNER_BRAKE_SHARE);
    const reach = chase ? cap * cap / brake + 0.14 * Math.max(0, c.speed) : Math.min(CORNER_REACH_M, cap * cap / brake);
    const limit = this.cornerCap(path, sc.seg, sc.s, 0, reach, g, brake, cap, sc);
    const left = path.length - sc.s;
    if (sc.next < 0 || left >= reach) return limit;
    return this.cornerCap(this.paths[sc.next]!, 0, 0, left, reach, g, brake, limit, sc);
  }

  private cornerCap(path: StreetPath, seg: number, s: number, offset: number, reach: number, g: number, brake: number, limit: number, sc: StreetCop): number {
    const chase = sc.mode === 'chase';
    const reaction = chase ? 0.14 * Math.max(0, sc.car.speed) : 0;
    const pace = !chase ? 1 : sc.car.type === 'interceptor-c5' ? 1.035 : sc.car.type === 'swat' ? 1.015 : 1.025;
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
      const v = Math.max(CORNER_FLOOR, turnSpeedFor(1 / curv, g) * pace);
      limit = Math.min(limit, Math.sqrt(v * v + brake * Math.max(0, d - reaction)));
    }
    return limit;
  }

  private offRailAim(sc: StreetCop): void {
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

  private aimRail(sc: StreetCop, look: number): void {
    const path = this.paths[sc.path]!;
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
    const offset = sc.mode === 'chase' && !sc.passing && !sc.offset && !sc.car.onViaduct && target.kind !== 'uturn'
      ? racingLine(sc.car, sc.bend, sc.bendDistance, look) : sc.offset;
    this.aim.x = target.xs[k]! + (target.xs[k + 1]! - target.xs[k]!) * u - target.fz[k]! * offset;
    this.aim.z = target.zs[k]! + (target.zs[k + 1]! - target.zs[k]!) * u + target.fx[k]! * offset;
  }

  private limitByLeader(sc: StreetCop, dt: number, ctx: PoliceContext): void {
    const c = sc.car;
    let target = 0;
    sc.squeezing = false;
    if (ctx.forEachVehicleInto) {
      const scan = this.scan;
      const v = Math.abs(c.speed);
      const brake = c.spec.brake * GAP_BRAKE_SHARE;
      const look = Math.max(GAP_LOOK_MIN, v * GAP_LOOK_PER_MPS);
      scan.gap = Infinity; scan.blocker = null; scan.rearGap = Infinity; scan.laneGapLeft = Infinity; scan.laneGapRight = Infinity;
      scan.reach = Math.max(sc.mode === 'chase' ? look : SCAN_REACH_MIN, SCAN_REACH_BASE + v * SCAN_REACH_PER_MPS + (v * v) / (2 * brake)) + c.halfLen;
      this.neighbors.length = 0;
      ctx.forEachVehicleInto(c.pos.x, c.pos.y, this.neighbors, Math.min(SCAN_MAX, Math.max(scan.reach, look) + SCAN_PAD));
      scanVehicleGaps(this.neighbors, c, scan, Math.sin(c.angle), Math.cos(c.angle));
      const blocker = this.scan.blocker;
      const ignored = blocker !== null && sc.direct && blocker === ctx.player;
      const along = blocker ? blocker.vel.x * Math.sin(c.angle) + blocker.vel.y * Math.cos(c.angle) : 0;
      const passLook = sc.mode === 'chase'
        ? Math.min(scan.reach, look + PASS_ALIGNMENT_S * Math.max(0, v - along))
        : look;
      const slowed = blocker !== null && !ignored && scan.gap < passLook && along < sc.want - OVERTAKE_SLOWER;
      const canPass = sc.mode === 'chase' || sc.mode === 'search';
      if (canPass && (sc.queueRecovery || (slowed && blocker?.role !== 'police') || sc.passing)) {
        target = this.freeLane(sc, ctx, passLook, scan.gap);
      }
      if (sc.squeezing) {
        sc.want = Math.min(sc.want, SQUEEZE_SPEED);
      } else if (blocker && !ignored) {
        const teammate = sc.mode === 'chase' && blocker.role === 'police' ? this.states.get(blocker) : undefined;
        const buffer = teammate?.passing || teammate?.mode === 'reverse' ? Math.min(3, v * 0.25) : 0;
        const gap = Math.max(0, scan.gap - buffer - (canPass && slowed && target === 0 ? GAP_ENTRY_MIN : 0));
        const cap = along >= 0
          ? Math.sqrt(along * along + 2 * brake * gap)
          : Math.max(0, along + Math.sqrt(2 * brake * gap));
        sc.want = Math.min(sc.want, cap);
      }
    }
    if (sc.queueRecovery && !target && !this.scan.blocker) sc.queueRecovery = false;
    sc.passing = target !== 0;
    const rate = sc.mode === 'chase' && c.type === 'interceptor-c5' ? OVERTAKE_RATE * 1.15 : OVERTAKE_RATE;
    if (sc.onRail) sc.offset += clamp(target - sc.offset, -rate * dt, rate * dt);
    else sc.offset = target;
  }

  /** Legacy gapPlan on the lane frame: lateral offset (left +) of the free slot nearest the current line, 0 when the own line is free. */
  private freeLane(sc: StreetCop, ctx: PoliceContext, look: number, gap: number): number {
    const c = sc.car;
    let dx = Math.sin(c.angle), dz = Math.cos(c.angle), ox = c.pos.x, oz = c.pos.y;
    if (sc.onRail && !sc.direct) {
      const path = this.paths[sc.path]!, k = sc.seg;
      dx = path.fx[k]!; dz = path.fz[k]!;
      const span = path.cum[k + 1]! - path.cum[k]!;
      const u = span > 0 ? clamp((sc.s - path.cum[k]!) / span, 0, 1) : 0;
      ox = path.xs[k]! + (path.xs[k + 1]! - path.xs[k]!) * u;
      oz = path.zs[k]! + (path.zs[k + 1]! - path.zs[k]!) * u;
    } else {
      if (!Number.isFinite(sc.passAngle)) {
        const leader = this.scan.blocker;
        const parallel = gap > GAP_ENTRY_MIN && leader?.role === 'traffic'
          && Math.cos(leader.angle - c.angle) > 0.8;
        sc.passAngle = parallel ? leader.angle : c.angle;
        dx = Math.sin(sc.passAngle);
        dz = Math.cos(sc.passAngle);
        sc.passLine = -dz * ox + dx * oz;
      }
      dx = Math.sin(sc.passAngle); dz = Math.cos(sc.passAngle);
      const lateral = sc.passLine + dz * ox - dx * oz;
      ox -= dz * lateral;
      oz += dx * lateral;
    }
    const lx = -dz * DRIVE_SIDE, lz = dx * DRIVE_SIDE;
    const right = sc.mode === 'chase' ? GAP_LEFT_M : GAP_RIGHT_M;
    const pad = c.spec.wid * 0.5 + GAP_PAD;
    const pass = Math.min(look, Math.max(0, gap) + 2 * c.halfLen + GAP_PASS_EXTRA);
    const lo = this.gapLo, hi = this.gapHi;
    const ax = this.aim.x - c.pos.x, az = this.aim.z - c.pos.y;
    let fits = sc.direct && !sc.passing && !sc.queueRecovery && !ctx.onFoot && !sc.radioAim
      && this.scan.blocker?.role === 'traffic' && Math.abs(sc.passAngle - c.angle) < 0.01
      && ax * dx + az * dz > 0 && Math.abs(ax * lx + az * lz) < 0.25;
    let n = 0, entryGap = gap;
    for (const o of this.neighbors) {
      if (o === c || !o.alive || n === GAP_CARS) continue;
      if (sc.direct && o === ctx.player) continue;
      if (Math.abs(o.roadY - c.roadY) > VERT_GATE) continue;
      const rx = o.pos.x - c.pos.x, rz = o.pos.y - c.pos.y;
      const fwd = rx * dx + rz * dz;
      const along = o.vel.x * dx + o.vel.y * dz;
      if (fwd + o.halfLen < -c.halfLen - GAP_REAR_M) continue;
      if (fwd - o.halfLen - c.halfLen > pass + Math.max(0, -along) * GAP_ONCOMING_LOOK) continue;
      const ofx = Math.sin(o.angle), ofz = Math.cos(o.angle);
      const ext = Math.abs(ofx * lx + ofz * lz) * o.halfLen + Math.abs(ofx * dx + ofz * dz) * o.spec.wid * 0.5;
      const lat = (o.pos.x - ox) * lx + (o.pos.y - oz) * lz;
      const lateralSpeed = o.vel.x * lx + o.vel.y * lz;
      if (fits) {
        const untilClear = (fwd + o.halfLen + c.halfLen) / Math.max(1, Math.min(c.speed, SQUEEZE_SPEED) - along);
        const closing = Math.max(0, -Math.sign(lat) * lateralSpeed);
        if (Math.abs(lat) < ext + c.spec.wid * 0.5 + closing * Math.max(0.6, untilClear)) fits = false;
      }
      const route = sc.mode === 'chase' && o.role === 'traffic' ? ctx.traffic?.forecast?.(o, ctx.time) : undefined;
      const encounter = Math.min(1.5, Math.max(0.25, fwd / Math.max(1, c.speed - along)));
      const travel = route ? route.dx(encounter) * lx + route.dz(encounter) * lz : lateralSpeed * 0.6;
      const a = lat - ext - pad + Math.min(0, travel);
      const b = lat + ext + pad + Math.max(0, travel);
      if (b <= -right || a >= GAP_LEFT_M) continue;
      if (a < GAP_OWN_M && b > -GAP_OWN_M) entryGap = Math.min(entryGap, fwd - c.halfLen - o.halfLen);
      let k = n++;
      while (k > 0 && lo[k - 1]! > a) { lo[k] = lo[k - 1]!; hi[k] = hi[k - 1]!; k--; }
      lo[k] = a; hi[k] = b;
    }
    if (fits && n < GAP_CARS) {
      sc.squeezing = true;
      this.aim.x = c.pos.x + dx * look;
      this.aim.z = c.pos.y + dz * look;
      return 0;
    }
    let cur = -right;
    for (let k = 0; k < n; k++) {
      if (lo[k]! <= GAP_OWN_M && hi[k]! >= -GAP_OWN_M) { cur = NaN; break; }
    }
    if (!Number.isNaN(cur)) return 0;
    const preferred = sc.passing ? sc.offset * DRIVE_SIDE : 0;
    const entry = this.passEntry(c, entryGap);
    sc.passEntry = entry;
    let best = Infinity, pick = 0;
    cur = -right;
    for (let k = 0; k <= n && cur < GAP_LEFT_M; k++) {
      const top = k < n ? Math.min(lo[k]!, GAP_LEFT_M) : GAP_LEFT_M;
      if (top - cur > 0.05) {
        const inset = Math.min(GAP_INSET_MAX, (top - cur) * 0.5);
        const lat = clamp(preferred, cur + inset, top - inset);
        const open = this.laneOpen(c, ox, oz, dx, dz, lx, lz, lat, entry);
        const switchCost = preferred * lat < 0 ? 1.5 : 0;
        const score = switchCost + Math.abs(lat - preferred) + (sc.mode !== 'chase' && lat > pad ? GAP_ONCOMING_BIAS : 0) + (open === 2 ? GAP_CURB_BIAS : 0);
        if (open > 0 && score < best && clearVehiclePath(c, this.neighbors,
          ox + dx * entry * 0.5 + lx * lat, oz + dz * entry * 0.5 + lz * lat, sc.direct)) {
          best = score;
          pick = lat;
        }
      }
      if (k < n) cur = Math.max(cur, hi[k]!);
    }
    return pick * DRIVE_SIDE;
  }

  private passEntry(c: Vehicle, gap: number): number {
    return clamp(gap + 2, GAP_ENTRY_MIN, GAP_ENTRY_BASE + Math.abs(c.speed) * GAP_ENTRY_PER_MPS);
  }

  /** 0 blocked by a solid, 1 on the carriageway, 2 over the sidewalk (cops climb curbs like the player). */
  private laneOpen(c: Vehicle, ox: number, oz: number, dx: number, dz: number, lx: number, lz: number, lat: number, entry: number): number {
    const city = this.deps.city;
    const x = ox + lx * lat, z = oz + lz * lat;
    let road = true;
    for (let k = 1; k <= 2; k++) {
      const px = x + dx * entry * 0.5 * k, pz = z + dz * entry * 0.5 * k;
      if (this.walls.blocked(c, px, pz, c.spec.wid / 2, !c.onViaduct)) return 0;
      if (!city.isOnRoad(px, pz, 0)) road = false;
    }
    return road ? 1 : 2;
  }

  private track(sc: StreetCop, dt: number): boolean {
    const c = sc.car;
    const reversing = sc.mode === 'reverse';
    const wallStop = sc.wallLimit < STUCK_SPEED;
    const blocked = !reversing && c.stun <= 0 && (sc.mode === 'patrol' ? sc.want : sc.desire) > STUCK_WANT && c.groundSpeed() < STUCK_SPEED;
    sc.stuckT = blocked ? sc.stuckT + dt : 0;
    if (blocked || reversing) sc.jamT += dt;
    else if (c.speed > FOLLOW_SPEED) { sc.jamT = 0; sc.escapeSide = 0; }
    const noseBlocked = blocked && sc.stuckT >= 0.35 && (wallStop || (!c.onViaduct &&
      this.walls.blocked(c, c.pos.x + Math.sin(c.angle) * c.halfLen,
        c.pos.y + Math.cos(c.angle) * c.halfLen, c.spec.wid / 2)));
    const queueBlocked = blocked && sc.stuckT >= 0.65 && !!this.scan.blocker && this.scan.blocker.groundSpeed() < STUCK_SPEED;
    if (noseBlocked || queueBlocked || sc.stuckT > STUCK_S) {
      const lastSide = sc.escapeSide;
      sc.escapeSide = 0;
      if (noseBlocked) {
        const dx = Math.sin(c.angle), dz = Math.cos(c.angle);
        const side = lastSide ? -lastSide : (this.aim.x - c.pos.x) * dz >= (this.aim.z - c.pos.y) * dx ? 1 : -1;
        for (const sign of [side, -side]) {
          if (this.laneOpen(c, c.pos.x, c.pos.y, sign * dz, -sign * dx, dx, dz, 0, c.spec.len) === 1) {
            sc.escapeSide = sign;
            break;
          }
        }
      }
      const leader = this.scan.blocker;
      sc.queueRecovery = sc.mode === 'chase' && !!leader && (!noseBlocked || leader.role === 'traffic') && this.neighbors.includes(leader);
      if (sc.queueRecovery && leader) {
        sc.onRail = false;
        sc.passAngle = Math.abs(Math.cos(leader.angle - c.angle)) > 0.5 ? leader.angle : c.angle;
        if (Math.cos(sc.passAngle - c.angle) < 0) sc.passAngle += Math.PI;
        sc.passLine = -Math.cos(sc.passAngle) * leader.pos.x + Math.sin(sc.passAngle) * leader.pos.y;
      }
      sc.reverseT = sc.queueRecovery ? 2.3 : REVERSE_S;
      sc.turnSide = 0;
      sc.onRail = false;
      sc.mode = 'reverse';
      sc.stuckT = 0;
      this.stats.reverses++;
    }
    const lost = !sc.onRail && !sc.direct && sc.mode !== 'patrol' && !c.onViaduct && !this.deps.city.isOnRoad(c.pos.x, c.pos.y, 0);
    sc.lostT = lost ? sc.lostT + dt : 0;
    if (!lost) sc.roadOk = false;
    const lostDue = sc.lostT > LOST_RECYCLE_S;
    if (sc.jamT <= RECYCLE_S && !lostDue) return false;
    if (!this.deps.hidden(c.pos.x, c.pos.y, HIDDEN_R)) {
      if (lostDue) sc.lostT = LOST_RECYCLE_S - REBIND_EVERY;
      return false;
    }
    this.stats.recycled++;
    return true;
  }

  private move(sc: StreetCop, dt: number): void {
    const c = sc.car;
    c.groundAt ??= this.hitWorld.groundFor(c);
    const onRoad = c.groundAt(c.pos.x, c.pos.y) === 0;
    const offroad = c.offroadFraction(onRoad, (x, z) => this.hitWorld.surfaceAt(c, x, z)) * POLICE_OFFROAD_MULT;
    const grip = terrainGrip(offroad);
    sc.grip = grip;
    if (sc.want < 0 || !(sc.wallScan > 0)) {
      sc.wallLimit = this.walls.speedLimit(c, this.aim, sc.want, grip);
      sc.wallSteer = this.walls.steering;
      sc.wallScan = WALL_SCAN_PERIOD;
    }
    sc.wallScan -= dt;
    const target = Math.min(sc.want * terrainSpeedScale(offroad), sc.wallLimit);
    const error = wrapAngle(Math.atan2(this.aim.x - c.pos.x, this.aim.z - c.pos.y) - c.angle);
    const backing = c.speed < 0 || (target < 0 && c.speed <= (sc.mode === 'reverse' ? 1.5 : 0.4));
    const recovery = sc.mode === 'chase' && !sc.turnSide ? slideRecovery(c) : 0;
    this.controls.steer = clamp(error * (backing ? -2 : 2) - recovery, -1, 1);
    if (sc.turnSide && sc.threePoint.active) this.controls.steer = sc.threePoint.steer;
    if (sc.wallSteer && sc.mode === 'chase' && !sc.turnSide && c.speed > 0 &&
      (c.onPlaceRoad || (sc.direct && !sc.passing && !sc.squeezing)) && this.controls.steer * sc.wallSteer <= 0) {
      this.controls.steer = 0.32 * sc.wallSteer;
    }
    // Fade the pursuit launch boost before the factory top-speed equilibrium.
    const launch = sc.mode === 'chase' && target > 0
      ? 1 + 0.22 * clamp((0.85 - Math.abs(c.speed) / c.spec.maxSpeed) / 0.3, 0, 1) * (1 - offroad) : 1;
    this.controls.throttle = clamp((target - c.speed) / (c.spec.accel * dt), 0, launch * (1 - Math.abs(recovery)));
    this.controls.brake = clamp((c.speed - target) / ((c.spec.brake || CONFIG.BRAKE_DECEL) * grip * dt), 0, 1);
    // Vehicle.step already integrates the impact velocity stored by applyImpulse.
    c.push.set(0, 0);
    this.terrain.offroad = offroad;
    c.step(dt, this.controls, onRoad, c.roadGrade, this.terrain);
    stepSpin(c, dt);
    if (target === 0 && Math.abs(c.speed) < 0.4 && c.groundSpeed() < 0.4) {
      c.speed = 0;
      c.vel.set(0, 0);
    }
  }

  private finish(sc: StreetCop, dt: number, ctx: PoliceContext, heat: number, dist: number): void {
    const c = sc.car;
    const { audio, graphics, vehicleFactory } = this.deps;
    updateVehicleSupport(c);
    const impact = this.hitWorld.resolve(c, dt);
    if (impact > 0 && dist < EFFECT_M) graphics.sparks(c.pos.x, c.pos.y, 0xffffff, clamp(Math.ceil(impact), 1, 10));
    if (c.fireTimer > 0) {
      c.fireTimer -= dt;
      if (c.fireTimer <= 0) c.alive = false;
    }
    c.syncMesh(vehicleFactory.lampMatTail, vehicleFactory.lampMatBrake, dt, dist >= DISTANT_SUSPENSION_M);
    if (sc.warnT > 0) sc.warnT -= dt;
    flashSiren(c, ctx.time, heat >= 1, sc.warnT > 0);
    if (sc.warnHorn) {
      sc.warnHorn = false;
      audio.horn?.(dist, 1);
    }
    if (dist < EFFECT_M) c.drawEffects(graphics);
  }

  private follow(sc: StreetCop, dt: number): void {
    const c = sc.car;
    const path = this.paths[sc.path]!;
    let ds = (c.vel.x * path.fx[sc.seg]! + c.vel.y * path.fz[sc.seg]!) * dt;
    if (!sc.passing && c.speed > 0 && Math.hypot(c.pos.x - this.aim.x, c.pos.y - this.aim.z) < c.halfLen) {
      // A cut corner can reach the lookahead before projected travel catches up.
      ds = this.railAimDistance;
    }
    this.advance(sc, ds);
    if (!sc.onRail) return;
    const lane = this.paths[sc.path]!;
    const k = sc.seg;
    const span = lane.cum[k + 1]! - lane.cum[k]!;
    const u = span > 0 ? clamp((sc.s - lane.cum[k]!) / span, 0, 1) : 0;
    const x = lane.xs[k]! + (lane.xs[k + 1]! - lane.xs[k]!) * u, z = lane.zs[k]! + (lane.zs[k + 1]! - lane.zs[k]!) * u;
    if ((c.pos.x - x) ** 2 + (c.pos.y - z) ** 2 > DETACH_M * DETACH_M) sc.onRail = false;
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
