import { markWallImpact } from '../../game/wall-damage';
import { MountainCamera } from '../../graphics/mountain-camera';
import { TrafficForecast } from './traffic-forecast';
import { signalApproachBrake, STREET_STOP_MARGIN as STOP_MARGIN, type StreetSignalsApi } from '../../city/street-signals';
import * as THREE from 'three';
import { CONFIG } from '../../../models/constants';
import { trafficAvailable } from '../../../models/traffic-types';
import { BAVARIAN_SPECIAL, VEHICLE_PAINTS } from '../../../models/vehicle-paints';
import { DRIVE_SIDE } from '../../../models/road-profile';
import { TILE_DEPTH_M, TILE_WIDTH_M } from '../../../models/world-descriptor';
import { clamp, lerp, wrapAngle } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import type { AudioService } from '../../audio.service';
import { StreetTyres } from '../../game/street-tyres';
import type { CityService } from '../../city.service';
import type { GraphicsService } from '../../graphics.service';
import type { VehicleFactoryService } from '../../vehicle-factory.service';
import { steerViaduct, syncTrailerVisuals, syncVisuals, type AimPoint } from '../car-step-motion';
import { rideStreetDeck } from '../../game/vehicle-support';
import { MedianRecovery } from './median-recovery';
import { driveTo, routeProgress, steeringLook, swingAt } from './street-driver';
import { onPlaceRoad, placeRoadCollide } from '../../game/place-support';
import { stepImpactSlide, stepSpin } from '../../../models/vehicle-impact';
import { nearestDir, removeCarAt } from '../grid-dir';
export { YIELD_SIDE } from '../police-yield';
import { PoliceYield } from '../police-yield';
import { type FrontScan, recordFrontGap, VERT_GATE } from '../scan-passes';
import type { SensorContext, TrafficSensors } from '../sensors';
import type { TrafficSpawner } from '../spawn';
import { detachTrailer, followTrailer, trailerCenter } from '../trailer';
import type { VehiclePool } from '../vehicle-pool';
import { SEMI_TRAIN_LEN, SEMI_TRAILER_LEN } from '../../vehicles/stylized/semi/rig';
import { LaneAtlas } from './lane-atlas';
import { nearestOnPaths, placePath, RING_RANK, type PathHit, type StreetLaneGraph, type StreetPath } from './lane-graph';

import { heavyBarred, laneCruise, StreetPopulation, type PopulationCar } from './street-population';

export interface StreetTrafficStats { spawned: number; promoted: number; demoted: number; evicted: number; gridlocks: number; redStops: number; uTurns: number; ringIn: number; ringOut: number }

export function civilBudget(rush: number, policeCount: number): number {
  return Math.max(CONFIG.TRAFFIC_CIVIL_FLOOR, Math.round(lerp(CONFIG.MIN_TRAFFIC, CONFIG.MAX_TRAFFIC, rush)) - Math.max(0, policeCount - CONFIG.COP_PATROL_UNITS));
}

export interface StreetTrafficContext extends SensorContext { readonly entryTarget?: Vehicle | null; isActiveVehicle(vehicle: Vehicle): boolean; readonly player: Vehicle; readonly time: number; readonly heat: number }

export interface StreetTrafficDeps {
  readonly seed?: string;
  readonly graph: StreetLaneGraph;
  readonly signals?: StreetSignalsApi;
  readonly spawner: TrafficSpawner;
  readonly pool: VehiclePool;
  readonly cars: Vehicle[];
  readonly sensors: TrafficSensors;
  readonly graphics: GraphicsService;
  readonly vehicleFactory: VehicleFactoryService;
  readonly city: Pick<CityService, 'collideBuildings'> & Partial<Pick<CityService, 'isOnRoad' | 'wheelSurface' | 'tyres'>>;
  readonly audio: Pick<AudioService, 'explosion' | 'horn'>;
  readonly scene: THREE.Scene;
  readonly inView: (x: number, z: number) => boolean;
}

type Visible = (x: number, z: number) => boolean;

interface TrafficBubble {
  readonly x: number;
  readonly z: number;
  readonly fx: number;
  readonly fz: number;
  readonly approach: number;
}

const COMFORT = 0.6;
const MIN_REACTION = 0.35;
const MIN_GAP = 1;
const ROOM_CLEARANCE = 2.5;
const CLAIM_LEAD = 1;
const YIELD_WINDOW = 14;
const YIELD_WINDOW_PER_MPS = 1.5;
const RING_WINDOW = 18;
const RING_WINDOW_MIN = 12;
const RING_HOPS = 16;
const FIRST_COME_MARGIN = 0.3;
const LOOKAHEAD = 70;
const LEADER_HOPS = 4;
const LANE_SCAN_MAX_M = 180;
const BOX_SCAN_MAX_M = 60;
const CITY_SCAN_MAX_M = 60;
const OFFSET_RETURN = 2;
const DETACH_M = 3;
const ATTACH_M = 6;
const MIN_APPROACH = 24;
const MAX_APPROACH = 110;
const CAMERA_MARGIN = 20;
const ORBIT_RESERVE_RADIUS = 55;
const ORBIT_RESERVE_SLOTS = 2;
const SWITCH_INTERVAL = 0.1;
const POPULATION_RADIUS = 1;
const BUBBLE_SEARCH_RANGE = 230;
const PLACE_LEAD_FROM_MPS = 20;
const PLACE_LEAD_PER_MPS = 8;
const PLACE_LEAD_MAX = 80;
const APPROACH_HALF_WIDTH = 32;
const EXIT_MARGIN = 6;
const INITIAL_FILL_RANGE = 90;
const JUNCTION_MARGIN = 3;

export const junctionMargin = (length: number, front: number, rear: number): number => Math.min(JUNCTION_MARGIN, (length - front - rear) / 4);
const ADMISSION_NEIGHBORS = 60;
const STOPPED = 0.3;
const QUEUE_GAP = 9;
const ROAD_SCAN_SECONDS = 1;
const HOLDING_SPEED = 1;
const FORCE_SECONDS = 6;
const DETOUR_GAP = 14;
const DETOUR_WAIT_SHARE = 0.4;
const HONK_WAIT_SHARE = 0.15;
const DETOUR_MARGIN = 0.7;
const DETOUR_MAX = 6.5;
const DETOUR_RETRY = 0.5;
const DETOUR_LOOK = 45;
const DETOUR_LANE = 2.6;
const DETOUR_CLEAR = 2;
const DETOUR_SLACK = 0.3;
const DETOUR_NOSE = 1;
const DETOUR_SPEED = 5;
const DETOUR_ABORT_SPEED = 2;
const DETOUR_STANDOFF = 12;
const DETOUR_RUN_BASE = 2.5;
const DETOUR_RUN_PER_M = 2.2;
const DETOUR_LOOK_BASE = 2.5;
const DETOUR_LOOK_PER_MPS = 0.5;
const DETOUR_PULL_SPEED = 3;
const DETOUR_LEFT_BIAS = 0.5;
const LANE_LOOK_BASE = 10;
const LANE_LOOK_PER_MPS = 0.8;
const DETOUR_DONE_LAT = 0.1;
const DETOUR_DONE_YAW = 0.03;
const LANE_PACE_JITTER = 0.06;

class CarState {
  readonly recovery = new MedianRecovery();
  forecast?: TrafficForecast;
  car!: Vehicle;
  population: PopulationCar | null = null;
  slot = 0;
  path = 0;
  s = 0;
  seg = 0;
  next = -1;
  ringExit = -1;
  claimed = -1;
  held = -1;
  waitT = 0;
  boxT = 0;
  yielding = false;
  queued = false;
  red = false;
  redStopped = false;
  forceT = 0;
  seq = 0;
  px = 0;
  pz = 0;
  rear = 0;
  detour = 0;
  detourGoal = 0;
  yieldGoal = 0;
  curbTarget = 0;
  nextCurbScan = 0;
  blockedT = 0;
  passing: Vehicle | null = null;
  frontBlocker: Vehicle | null = null;
  nextRoadScan = 0;
  knocked = false;
  yawErr = 0;
  pace = 1;
}

function rage(base: number): number {
  return base / clamp(CONFIG.TRAFFIC_ROAD_RAGE, 0.1, 5);
}

function slotOf(list: Int32Array, value: number): number {
  for (let i = 0; i < list.length; i++) if (list[i] === value) return i;
  return -1;
}

function has(list: Int32Array, value: number): boolean {
  for (let i = 0; i < list.length; i++) if (list[i] === value) return true;
  return false;
}

function decelCapOf(t: Vehicle): number {
  return (t.spec.brake || CONFIG.BRAKE_DECEL) * 0.75;
}

function safeSpeed(gap: number, leader: number, brake: number, tau: number): number {
  const lag = brake * tau;
  return -lag + Math.sqrt(lag * lag + leader * leader + 2 * brake * Math.max(0, gap));
}

export class StreetTraffic {
  readonly stats: StreetTrafficStats = { spawned: 0, promoted: 0, demoted: 0, evicted: 0, gridlocks: 0, redStops: 0, uTurns: 0, ringIn: 0, ringOut: 0 };

  private readonly paths: readonly StreetPath[];
  private readonly population: StreetPopulation;
  private readonly candidates: PopulationCar[] = [];
  private switchAt = 0;
  hour: number = CONFIG.DAY_START;
  private readonly pickType = (): Vehicle['type'] => this.deps.vehicleFactory.randomTrafficType(this.hour);
  private readonly states = new Map<Vehicle, CarState>();
  private readonly list: CarState[] = [];
  private readonly byPath = new Map<number, Set<CarState>>();
  private readonly free: CarState[] = [];
  private minS: Float64Array;
  private maxS: Float64Array;
  private seen = { version: -1, i: NaN, j: NaN };
  private readonly indexedPaths: number[] = [];
  private claimSeq = 0;
  private readonly hit: PathHit = { path: 0, s: 0, dist: 0, seg: 0 };
  private readonly normal = new THREE.Vector2();
  private readonly probe = new THREE.Vector2();
  private readonly controls = { throttle: 0, brake: 0, reverseThrottle: 0, steer: 0, handbrake: false };
  private readonly tyres: StreetTyres;
  private readonly aim: AimPoint = { x: 0, z: 0 };
  private readonly probeNormal = new THREE.Vector2();
  private readonly police = new PoliceYield();
  private readonly scan: FrontScan = { gap: Infinity, blocker: null, reach: 0 };

  constructor(private readonly deps: StreetTrafficDeps) {
    this.tyres = deps.city?.tyres?.street ?? new StreetTyres();
    this.paths = deps.graph.paths;
    const atlas = deps.graph;
    this.population = new StreetPopulation(this.paths, atlas instanceof LaneAtlas && deps.seed ? {
      seed: deps.seed,
      laneKey: id => {
        const slab = atlas.slabOf(id);
        return slab?.lanes ? [slab.i, slab.j, id - slab.base].join(':') : undefined;
      },
    } : undefined);
    this.minS = new Float64Array(this.paths.length).fill(Infinity);
    this.maxS = new Float64Array(this.paths.length).fill(-1);
  }

  get signals(): StreetSignalsApi | undefined { return this.deps.signals; }

  get graph(): StreetLaneGraph { return this.deps.graph; }

  get populationRecords(): readonly Readonly<Pick<PopulationCar, 'id' | 'type' | 'car' | 'switchedAt'>>[] {
    return this.population.cars;
  }

  reset(): void {
    this.list.length = 0;
    this.free.length = 0;
    this.states.clear();
    this.byPath.clear();
    this.scan.blocker = null;
    this.population.reset();
    this.candidates.length = 0;
    this.seen.version = -1;
    this.switchAt = 0;
    this.claimSeq = 0;
    Object.assign(this.stats, { spawned: 0, promoted: 0, demoted: 0, evicted: 0, gridlocks: 0, redStops: 0, uTurns: 0, ringIn: 0, ringOut: 0 });
  }

  initialSpawn(player: Vehicle, visible: Visible): void {
    this.syncGraph(player);
    this.population.seed(this.pickType, player.pos.x, player.pos.y);
    if (this.population.time > 0) return;
    const budget = civilBudget(0, 0);
    this.promoteNearby(player, visible, budget, budget, this.bubble(player));
  }

  drop(car: Vehicle, reuse = false, taken = false): void {
    const state = this.states.get(car);
    if (!state) return;
    if (state.population) {
      if (taken) this.population.retire(state.population);
      else this.population.replace(state.population, this.pickType());
    }
    state.population = null;
    const last = this.list.pop()!;
    if (last !== state) { this.list[state.slot] = last; last.slot = state.slot; }
    this.leavePath(state);
    this.states.delete(car);
    if (!taken) this.tyres.forget(car);
    state.frontBlocker = null;
    state.passing = null;
    if (reuse) this.free.push(state);
  }

  forecast(car: Vehicle, time: number): TrafficForecast | undefined {
    const state = this.states.get(car);
    if (!state || state.knocked || state.passing || car.speed <= 0 || car.receivingShove || car.spinRate) return undefined;
    const forecast = state.forecast ??= new TrafficForecast();
    forecast.update(car, state, this.paths, time);
    return forecast;
  }

  update(dt: number, ctx: StreetTrafficContext, budget: number, spawnRate: number): void {
    const { cars, graphics, inView, audio } = this.deps;
    const player = ctx.player;
    const carBudget = Math.min(budget, CONFIG.MAX_TRAFFIC);
    const viewReady = !!graphics.spawnCamera;
    this.syncGraph(player);
    this.seedAhead(player);
    this.index();
    for (let i = cars.length - 1; i >= 0; i--) {
      const t = cars[i]!;
      if (t.isTrailer && t.tractor && t.alive) continue;
      const ddx = t.pos.x - player.pos.x, ddz = t.pos.y - player.pos.y;
      const d2 = ddx * ddx + ddz * ddz;
      const cull = cars.length > carBudget && d2 > CONFIG.RUSH_CULL_DIST * CONFIG.RUSH_CULL_DIST;
      const receding = d2 > CONFIG.TRAFFIC_RECEDE_CULL * CONFIG.TRAFFIC_RECEDE_CULL
        && (t.vel.x - player.vel.x) * ddx + (t.vel.y - player.vel.y) * ddz > 0;
      const farAway = (d2 > CONFIG.TRAFFIC_DESPAWN ** 2 || cull || receding)
        && this.canRecycle(t);
      if (t.isTrailer) {
        if (t.alive && t.parked && (t.keep || !farAway)) continue;
        if (!t.alive) { graphics.explosion(t.pos.x, t.pos.y, 0xff8a3d, 20); audio.explosion(); }
        if (t.tractor) detachTrailer(t.tractor);
        this.recycleAt(i);
        continue;
      }
      if (farAway && !this.states.get(t)?.population) { this.recycleAt(i); continue; }
      if (!t.alive) {
        graphics.explosion(t.pos.x, t.pos.y, 0xff8a3d, 20);
        audio.explosion();
        this.recycleAt(i);
        continue;
      }
      if (this.step(t, dt, ctx)) { this.recycleAt(i); continue; }
      followTrailer(t);
      if (t.trailer) syncTrailerVisuals(t.trailer, dt, graphics, this.deps.vehicleFactory);
    }
    this.population.advance(dt, this.deps.signals);
    const time = this.population.time;
    if (!viewReady || time + 1e-9 < this.switchAt) return;
    this.switchAt = Math.floor((time + 1e-9) / SWITCH_INTERVAL + 1) * SWITCH_INTERVAL;
    const bubble = this.bubble(player);
    const reserve = this.demoteOutside(bubble);
    if (cars.length < carBudget) {
      this.promoteNearby(player, inView, carBudget, Math.max(1, Math.ceil(spawnRate * SWITCH_INTERVAL)), bubble, ctx, reserve);
    }
  }

  // The ghost cap keeps the nearest to this point: centred on a fast player they end short of the camera edge.
  private seedAhead(player: Vehicle): void {
    const speed = Math.hypot(player.vel.x, player.vel.y);
    const fast = speed > PLACE_LEAD_FROM_MPS && onPlaceRoad(player.pos.x, player.pos.y);
    const lead = fast ? Math.min(PLACE_LEAD_MAX, (speed - PLACE_LEAD_FROM_MPS) * PLACE_LEAD_PER_MPS) / speed : 0;
    this.population.seed(this.pickType, player.pos.x + player.vel.x * lead, player.pos.y + player.vel.y * lead);
  }

  private syncGraph(player: Vehicle): void {
    const atlas = this.deps.graph;
    if (!(atlas instanceof LaneAtlas)) return;
    const i = Math.round(player.pos.x / TILE_WIDTH_M), j = Math.round(player.pos.y / TILE_DEPTH_M);
    const { seen } = this;
    if (atlas.version === seen.version && i === seen.i && j === seen.j) return;
    const started = performance.now();
    Object.assign(seen, { version: atlas.version, i, j });
    if (this.minS.length < this.paths.length) {
      this.minS = new Float64Array(this.paths.length).fill(Infinity);
      this.maxS = new Float64Array(this.paths.length).fill(-1);
      this.indexedPaths.length = 0;
    }
    this.population.sync(atlas.coverage(i, j, POPULATION_RADIUS));
    this.recycleOnTombs(atlas);
    atlas.record('sync', started);
  }

  private recycleOnTombs(atlas: LaneAtlas): void {
    const { cars } = this.deps;
    for (let k = this.list.length - 1; k >= 0; k--) {
      const state = this.list[k]!;
      const t = state.car;
      if (!atlas.isTomb(state.path) || t.keep || !this.canRecycle(t)) continue;
      const tr = t.trailer;
      const index = cars.indexOf(t);
      if (index < 0) continue;
      const trailerIndex = tr ? cars.indexOf(tr) : -1;
      if (trailerIndex >= 0) this.recycleAt(trailerIndex);
      this.recycleAt(cars.indexOf(t));
    }
  }

  private canRecycle(t: Vehicle): boolean {
    return !!this.deps.graphics.spawnCamera && !this.deps.inView(t.pos.x, t.pos.y)
      && (!t.trailer || !this.deps.inView(t.trailer.pos.x, t.trailer.pos.y));
  }

  private recycleAt(i: number): void {
    const { cars, pool, scene } = this.deps;
    const t = cars[i]!;
    const lost = this.states.get(t);
    if (lost && this.deps.graph instanceof LaneAtlas && this.deps.graph.isTomb(lost.path) && this.deps.inView(t.pos.x, t.pos.y)) this.deps.graph.counters.droppedInView++;
    this.drop(t, true);
    removeCarAt(cars, i);
    pool.recycle(t, scene);
  }

  private index(): void {
    for (const path of this.indexedPaths) {
      this.minS[path] = Infinity;
      this.maxS[path] = -1;
    }
    this.indexedPaths.length = 0;
    for (const state of this.list) {
      if (this.minS[state.path] === Infinity) this.indexedPaths.push(state.path);
      if (state.s - state.rear < this.minS[state.path]!) this.minS[state.path] = state.s - state.rear;
      if (state.s > this.maxS[state.path]!) this.maxS[state.path] = state.s;
    }
  }

  private step(t: Vehicle, dt: number, ctx: StreetTrafficContext): boolean {
    if (t.parked || ctx.entryTarget === t) {
      t.speed = 0;
      t.vel.set(0, 0);
      t.braking = true;
      this.tyres.follow(this.deps.city, t, dt);
      syncVisuals(t, dt, ctx.time, false, t.dir, 0, 0, this.deps.graphics, this.deps.vehicleFactory);
      return false;
    }
    const state = this.states.get(t) ?? this.attach(t);
    if (!state) return this.strand(t, dt, ctx);
    if (state.population?.type === 'semi' && !t.trailer) {
      this.population.replace(state.population, this.pickType());
      state.population = null;
      state.rear = t.halfLen;
    }
    if (t.impactSliding) {
      state.knocked = true;
      state.recovery.reset();
      return this.tumble(t, state, dt, ctx);
    }
    if (state.knocked && !this.rebind(t, state)) return this.strand(t, dt, ctx);
    const dx = t.pos.x - state.px, dz = t.pos.y - state.pz;
    if (dx * dx + dz * dz > DETACH_M * DETACH_M && t.push.x * t.push.x + t.push.y * t.push.y < 1 && !this.rebind(t, state)) return this.strand(t, dt, ctx);
    if (state.forceT > 0) state.forceT -= dt;
    if (t.honkCd > 0) t.honkCd -= dt;
    const physical = this.paths[state.path]!.turnRadius !== undefined;
    const oldX = t.pos.x, oldZ = t.pos.y, oldAngle = t.angle, oldSpeed = t.speed;
    const target = this.accelerate(t, state, dt, ctx, physical);
    if (physical) {
      const path = this.paths[state.path]!;
      const terrain = this.tyres.step(this.deps.city, t, dt);
      const backing = state.recovery.step(t, path.fx[state.seg]!, path.fz[state.seg]!, dt, this.deps.sensors, ctx, terrain);
      if (!backing) {
        this.aimAt(path, state, steeringLook(t), t.spec.len > CONFIG.TRAFFIC_LONG_VEHICLE);
        driveTo(t, this.aim, target, dt, this.controls, terrain);
      }
      if (this.advance(t, state, routeProgress(t, path, state.seg, state.s, dt))) return true;
      const lane = this.paths[state.path]!;
      while (state.seg < lane.fx.length-1 && lane.cum[state.seg+1]! <= state.s) state.seg++;
      state.px = t.pos.x;
      state.pz = t.pos.y;
      state.detour = (t.pos.y-lane.zs[state.seg]!)*lane.fx[state.seg]! - (t.pos.x-lane.xs[state.seg]!)*lane.fz[state.seg]!;
    } else if (state.passing !== null || state.detourGoal !== 0 || state.detour !== 0 || state.yieldGoal !== 0) {
      if (this.drive(t, state, dt)) return true;
    } else {
      if (this.advance(t, state, t.speed * dt)) return true;
      this.place(t, state, dt);
    }
    if (!physical && t.spinRate) {
      state.yawErr += t.spinRate * dt;
      stepSpin(t, dt);
    }
    this.collide(t, state, dt, oldX, oldZ, oldAngle);
    this.watch(t, state, dt);
    if (t.stopT > CONFIG.TRAFFIC_DEADLOCK_T || state.boxT > CONFIG.TRAFFIC_BOX_EVICT) return this.relieve(t, state);
    const path = this.paths[state.path]!, fx = path.fx[state.seg]!, fz = path.fz[state.seg]!;
    const signal = state.passing !== null && state.detourGoal !== 0;
    const toward = state.detourGoal > 0 ? nearestDir(-fz, fx) : nearestDir(fz, -fx);
    t.deckLevel = path.level;
    rideStreetDeck(t);
    if (!physical) this.tyres.follow(this.deps.city, t, dt, oldSpeed, oldAngle);
    syncVisuals(t, dt, ctx.time, signal, toward, 0, 0, this.deps.graphics, this.deps.vehicleFactory);
    return false;
  }

  private tumble(t: Vehicle, state: CarState, dt: number, ctx: StreetTrafficContext): boolean {
    const oldX = t.pos.x, oldZ = t.pos.y, oldAngle = t.angle, oldSpeed = t.speed;
    stepImpactSlide(t, dt);
    this.collide(t, state, dt, oldX, oldZ, oldAngle);
    rideStreetDeck(t);
    this.tyres.follow(this.deps.city, t, dt, oldSpeed, oldAngle);
    syncVisuals(t, dt, ctx.time, false, t.dir, 0, 0, this.deps.graphics, this.deps.vehicleFactory);
    return false;
  }

  private strand(t: Vehicle, dt: number, ctx: StreetTrafficContext): boolean {
    t.speed = 0;
    t.vel.set(0, 0);
    t.push.set(0, 0);
    stepSpin(t, dt);
    t.stopT += dt;
    if (this.canRecycle(t)) {
      this.stats.evicted++;
      return true;
    }
    rideStreetDeck(t);
    this.tyres.follow(this.deps.city, t, dt);
    syncVisuals(t, dt, ctx.time, false, t.dir, 0, 0, this.deps.graphics, this.deps.vehicleFactory);
    return false;
  }

  private accelerate(t: Vehicle, state: CarState, dt: number, ctx: StreetTrafficContext, physical = false): number {
    const path = this.paths[state.path]!;
    const remaining = path.length - state.s;
    const decelCap = decelCapOf(t);
    const brake = Math.min(Math.max(4, t.spec.brake) * COMFORT, decelCap);
    const tau = Math.max(MIN_REACTION, t.reaction * 0.6);
    const next = state.next >= 0 ? this.paths[state.next]! : null;
    let target = Math.min(t.cruise, path.speedLimit);
    if (next && next.speedLimit < target) target = Math.min(target, Math.sqrt(next.speedLimit * next.speedLimit + 2 * brake * Math.max(0, remaining - t.halfLen)));
    state.red = false;
    const stop = next ? this.gate(t, state, next, remaining, brake, dt) : this.deps.inView(t.pos.x, t.pos.y) ? remaining - t.halfLen - STOP_MARGIN : Infinity;
    if (stop < Infinity) target = Math.min(target, safeSpeed(stop, 0, state.red ? signalApproachBrake(t.spec.brake) : brake, tau));
    target = Math.min(target, this.leaderLimit(t, state, remaining, brake, tau));
    target = Math.min(target, this.crossLimit(t, state, remaining, brake, tau));
    target = Math.min(target, this.sensorLimit(t, state, ctx, path.fx[state.seg]!, path.fz[state.seg]!, brake, tau));
    state.queued = state.red || state.queued || (this.scan.blocker !== null && this.scan.gap < QUEUE_GAP);
    const blocker = this.scan.blocker;
    if (!state.passing && blocker && blocker.role !== 'traffic' && blocker.speed < 1) target = Math.min(target, safeSpeed(this.scan.gap - DETOUR_STANDOFF, 0, brake, tau));
    target = Math.min(target, this.detourLimit(t, state, path, remaining, dt, ctx));
    target = Math.min(target, this.police.step(t, state, path, ctx, this.deps.city, dt));
    if (t.escapeCd > 0) { t.escapeCd -= dt; target = 0; }
    const redLimit = state.red ? Math.max(0, stop) / dt : Infinity;
    if (t.receivingShove) {
      target = Math.min(target, redLimit);
      const reverse = Math.min(0, t.speed);
      t.push.x += Math.sin(t.angle) * reverse;
      t.push.y += Math.cos(t.angle) * reverse;
    }
    const decel = t.receivingShove ? CONFIG.ROLLING_RESIST : decelCap;
    const diff = target - t.speed;
    if (physical) return Math.min(redLimit, Math.max(0,t.speed+clamp(diff,-decel*dt,t.accelCap*dt)));
    const previousSpeed = t.speed;
    t.speed = Math.max(0, t.speed + clamp(diff, -decel * dt, t.accelCap * dt));
    if (state.red && !t.receivingShove) t.speed = Math.min(t.speed, redLimit);
    t.braking = diff < -1.5 || (state.red && (previousSpeed > t.speed || t.speed < STOPPED));
    return t.speed;
  }

  private sensorLimit(t: Vehicle, state: CarState, ctx: StreetTrafficContext, fx: number, fz: number, brake: number, tau: number): number {
    const scan = this.scan;
    const v = t.speed;
    scan.gap = Infinity;
    scan.blocker = null;
    scan.reach = Math.max(8, 6 + v * 1.6 + (v * v) / (2 * brake)) + t.halfLen;
    const path = this.paths[state.path]!;
    const inBox = path.kind !== 'lane';
    const nearJunction = path.length - state.s <= scan.reach && state.next >= 0 && this.paths[state.next]!.kind !== 'lane';
    const nearPlayer = (ctx.player.pos.x - t.pos.x) ** 2 + (ctx.player.pos.y - t.pos.y) ** 2 <= MIN_APPROACH ** 2;
    const previous = state.frontBlocker;
    if (previous && previous.alive && !previous.isStored && (this.states.has(previous) || ctx.isActiveVehicle(previous))) {
      this.checkFront(t, state, previous, fx, fz, inBox);
    }
    const urgent = inBox || nearJunction || nearPlayer || state.queued || state.passing || scan.gap < QUEUE_GAP;
    if (urgent || ctx.time >= state.nextRoadScan || (previous && !scan.blocker)) {
      scan.gap = Infinity;
      scan.blocker = null;
      this.deps.sensors.fillNeighbors(t.pos.x, t.pos.y, Math.min(inBox ? BOX_SCAN_MAX_M : placePath(path) ? LANE_SCAN_MAX_M : CITY_SCAN_MAX_M, scan.reach + 20), ctx);
      for (const other of this.deps.sensors.neighbors) this.checkFront(t, state, other, fx, fz, inBox);
      state.nextRoadScan = ctx.time + ROAD_SCAN_SECONDS;
    }
    state.frontBlocker = scan.blocker;
    const blocker = this.scan.blocker;
    return blocker ? safeSpeed(scan.gap, Math.max(0, blocker.speed), brake, tau) : Infinity;
  }

  private checkFront(t: Vehicle, state: CarState, other: Vehicle, fx: number, fz: number, inBox: boolean): void {
    if (other === t || other === t.trailer || other === state.passing || Math.abs(other.roadY - t.roadY) > VERT_GATE) return;
    const dx = other.pos.x - t.pos.x, dz = other.pos.y - t.pos.y;
    const forward = dx * fx + dz * fz;
    if (forward <= 0 || forward > this.scan.reach + t.halfLen) return;
    const rival = this.states.get(other);
    if (rival && (this.outranks(state, rival) || (inBox && this.queuedOutside(rival, state)))) return;
    const lateral = Math.abs(dx * fz - dz * fx);
    if (rival && !inBox && this.paths[rival.path]!.kind === 'lane' && rival.path !== state.path) {
      const ox = Math.sin(other.angle), oz = Math.cos(other.angle);
      const alignment = fx * ox + fz * oz;
      if (alignment < -0.95) {
        const sideReach = other.halfLen * Math.abs(ox * fz - oz * fx) + other.spec.wid * 0.5 * Math.abs(alignment);
        if (lateral > t.spec.wid * 0.5 + sideReach + 0.1) return;
      }
    }
    recordFrontGap(this.scan, t, other, forward, lateral);
  }

  private detourLimit(t: Vehicle, state: CarState, path: StreetPath, remaining: number, dt: number, ctx: StreetTrafficContext): number {
    const passing = state.passing;
    const fx = path.fx[state.seg]!, fz = path.fz[state.seg]!;
    if (!passing) {
      const blocker = this.scan.blocker;
      const stuck = blocker !== null && blocker.role !== 'traffic' && blocker.speed < 1 && this.scan.gap < DETOUR_GAP && path.kind === 'lane';
      state.blockedT = stuck ? state.blockedT + dt : 0;
      if (!stuck) return Infinity;
      if (CONFIG.DRIVERS[t.driver].honk && t.honkCd <= 0 && state.blockedT > rage(t.patience * HONK_WAIT_SHARE)) {
        t.honkCd = lerp(2.0, 0.8, t.temper);
        this.deps.audio.horn(Math.hypot(t.pos.x - ctx.player.pos.x, t.pos.y - ctx.player.pos.y), t.temper + 0.3, t.type);
      }
      if (state.blockedT > rage(t.patience * DETOUR_WAIT_SHARE)) this.planDetour(t, state, blocker, fx, fz, remaining);
      return Infinity;
    }
    const along = (passing.pos.x - t.pos.x) * fx + (passing.pos.y - t.pos.y) * fz;
    if (along < -(state.rear + passing.halfLen + DETOUR_CLEAR) || passing.speed > DETOUR_ABORT_SPEED || !passing.alive || path.kind !== 'lane') {
      state.passing = null;
      state.detourGoal = 0;
      state.blockedT = 0;
      return Infinity;
    }
    state.queued = false;
    if (Math.abs(state.detourGoal - state.detour) <= DETOUR_SLACK) return DETOUR_SPEED;
    return along - t.halfLen - passing.halfLen < DETOUR_NOSE ? 0 : DETOUR_PULL_SPEED;
  }

  private planDetour(t: Vehicle, state: CarState, blocker: Vehicle, fx: number, fz: number, remaining: number): void {
    const lx = -fz, lz = fx;
    const bx = blocker.pos.x - state.px, bz = blocker.pos.y - state.pz;
    const across = Math.abs(Math.sin(blocker.angle) * lx + Math.cos(blocker.angle) * lz) * blocker.halfLen;
    const lat = bx * lx + bz * lz, clear = Math.max(blocker.radius, across) + t.radius + DETOUR_MARGIN;
    const pass = DRIVE_SIDE * clear;
    const goal = Math.abs(lat + pass) <= Math.abs(lat - pass) + DETOUR_LEFT_BIAS ? lat + pass : lat - pass;
    state.blockedT = rage(t.patience * DETOUR_WAIT_SHARE) - DETOUR_RETRY;
    if (Math.abs(goal) > DETOUR_MAX) return;
    const ahead = bx * fx + bz * fz;
    if (remaining < ahead + blocker.halfLen + state.rear + DETOUR_CLEAR) return;
    if (ahead - t.halfLen - blocker.halfLen < DETOUR_RUN_BASE + DETOUR_RUN_PER_M * Math.abs(goal)) return;
    for (const other of this.deps.cars) {
      if (other === t || other === blocker || other === t.trailer) continue;
      const ox = other.pos.x - state.px, oz = other.pos.y - state.pz;
      const lon = ox * fx + oz * fz;
      if (lon < -state.rear || lon > DETOUR_LOOK) continue;
      if (Math.abs(ox * lx + oz * lz - goal) < DETOUR_LANE) return;
    }
    state.passing = blocker;
    state.detourGoal = goal;
  }

  private queuedOutside(rival: CarState, me: CarState): boolean {
    return rival.claimed < 0 && rival.path !== me.next && this.paths[rival.path]!.kind === 'lane';
  }

  private outranks(me: CarState, other: CarState): boolean {
    const mine = this.paths[me.path]!;
    if (mine.ring !== null || mine.rank === RING_RANK) return false;
    const a = me.held >= 0 ? me.held : me.claimed, b = other.held >= 0 ? other.held : other.claimed;
    return a >= 0 && b >= 0 && me.seq < other.seq && has(this.paths[a]!.conflicts, b);
  }

  private crossLimit(t: Vehicle, state: CarState, remaining: number, brake: number, tau: number): number {
    state.yielding = false;
    const mine = state.held >= 0 ? state.held : state.claimed;
    if (mine < 0) return Infinity;
    const own = this.paths[mine]!;
    let limit = Infinity;
    for (const other of this.list) {
      if (other === state) continue;
      const theirs = other.held >= 0 ? other.held : other.claimed;
      if (theirs < 0) continue;
      const slot = slotOf(own.conflicts, theirs);
      if (slot < 0 || !this.inZone(other, theirs, own, other.held < 0)) continue;
      const them = this.paths[theirs]!;
      const entered = other.held >= 0 && other.car.speed >= HOLDING_SPEED && (other.path !== theirs || other.s + other.car.halfLen > them.zoneFrom[slotOf(them.conflicts, mine)]!);
      if (!entered && other.seq > state.seq) continue;
      const toZone = (state.path === mine ? -state.s : state.next === mine ? remaining : Infinity) + own.zoneFrom[slot]!;
      const gap = toZone - t.halfLen - STOP_MARGIN;
      if (gap < 0 || gap === Infinity) continue;
      limit = Math.min(limit, safeSpeed(gap, 0, brake, tau));
      if (other.car.speed >= HOLDING_SPEED) state.yielding = true;
    }
    return limit;
  }

  private leaderLimit(t: Vehicle, state: CarState, remaining: number, brake: number, tau: number): number {
    state.queued = false;
    const second = state.next >= 0 && this.paths[state.next]!.succ.length === 1 ? this.paths[state.next]!.succ[0]! : -1;
    const beyond = state.next >= 0 ? remaining + this.paths[state.next]!.length : 0;
    const look = Math.max(LOOKAHEAD, t.speed * tau + t.speed * t.speed / (2 * brake) + QUEUE_GAP);
    let limit = this.pathLeaderLimit(state, state.path, -state.s, t.halfLen, brake, tau, look);
    if (state.next >= 0 && state.next !== state.path) {
      limit = Math.min(limit, this.pathLeaderLimit(state, state.next, remaining, t.halfLen, brake, tau, look));
    }
    if (second < 0 || second === state.next || second === state.path) return limit;
    limit = Math.min(limit, this.pathLeaderLimit(state, second, beyond, t.halfLen, brake, tau, look));
    let tail = second, offset = beyond;
    for (let hop = 0; hop < LEADER_HOPS; hop++) {
      const tailPath = this.paths[tail]!;
      offset += tailPath.length;
      if (offset >= look || tailPath.succ.length !== 1) break;
      tail = tailPath.succ[0]!;
      limit = Math.min(limit, this.pathLeaderLimit(state, tail, offset, t.halfLen, brake, tau, look));
    }
    return limit;
  }

  private pathLeaderLimit(state: CarState, path: number, offset: number, halfLen: number, brake: number, tau: number, look: number): number {
    const occupants = this.byPath.get(path);
    if (!occupants) return Infinity;
    let limit = Infinity;
    for (const other of occupants) {
      const ahead = other.s + offset;
      if (other === state || (path === state.path && ahead <= 0)) continue;
      const gap = ahead - halfLen - other.rear - MIN_GAP;
      if (gap > look) continue;
      if (gap < QUEUE_GAP) state.queued = true;
      limit = Math.min(limit, safeSpeed(gap, Math.max(0, other.car.speed), brake, tau));
    }
    return limit;
  }

  private gate(t: Vehicle, state: CarState, next: StreetPath, remaining: number, brake: number, dt: number): number {
    if (next.kind !== 'connector' || next.ring !== null) return Infinity;
    const margin = t.halfLen + STOP_MARGIN;
    this.deps.signals?.demand(state.path, remaining - t.halfLen);
    const claimed = state.claimed === state.next;
    const atStop = remaining - margin;
    const color = this.deps.signals?.color(state.path) ?? 'green';
    const stopBrake = color === 'yellow' ? signalApproachBrake(t.spec.brake) : decelCapOf(t);
    const commits = claimed && atStop < t.speed * t.speed / (2 * stopBrake);
    if (color !== 'green' && !commits && (!claimed || atStop >= -0.00001)) {
      state.red = true;
      state.claimed = -1;
      state.waitT = 0;
      return Math.max(0, atStop);
    }
    if (claimed) return Infinity;
    const reach = (t.speed * t.speed) / (2 * brake) + t.speed * dt * 2 + CLAIM_LEAD + margin;
    if (remaining > reach) return Infinity;
    const approach = this.paths[state.path]!;
    const held = this.paths[state.held];
    const span = t.halfLen + state.rear;
    const exit = this.paths[next.succ[0]!];
    const allowed = (state.forceT > 0 && !approach.ring) || this.canClaim(t, state, next);
    const blocksRing = !allowed && held?.rank === RING_RANK && approach.kind === 'lane'
      && approach.length < span && exit && exit.length < span;
    const crowded = approach.turnRadius !== undefined && state.waitT >= CONFIG.TRAFFIC_YIELD_HOLD && !this.exitRoom(t,state,next);
    const needsAlternate = blocksRing || crowded
      || this.deps.signals?.controlsLane(state.path) && state.waitT >= CONFIG.TRAFFIC_YIELD_HOLD && !this.exitRoom(t, state, next);
    const alternate = needsAlternate ? this.freeExit(t, state, blocksRing || crowded ? span : 0) : -1;
    if (alternate >= 0) state.next = alternate;
    if (alternate >= 0 || allowed) {
      state.claimed = state.next;
      state.seq = ++this.claimSeq;
      state.waitT = 0;
      return Infinity;
    }
    state.waitT += dt;
    return remaining - margin;
  }

  private canClaim(t: Vehicle, state: CarState, connector: StreetPath): boolean {
    if (!this.exitRoom(t, state, connector)) return false;
    if (connector.rank !== RING_RANK && this.occupied(state, connector)) return false;
    if (connector.merge >= 0 && this.ringBusy(connector.merge, Math.max(RING_WINDOW_MIN, RING_WINDOW - 2 * state.waitT))) return false;
    const entitled = state.waitT >= CONFIG.TRAFFIC_YIELD_HOLD;
    for (const other of this.list) {
      if (other === state || other.claimed >= 0 || other.next < 0) continue;
      const lane = this.paths[other.path]!;
      if (lane.kind !== 'lane' || !has(connector.conflicts, other.next)) continue;
      if (lane.length - other.s > YIELD_WINDOW + other.car.speed * YIELD_WINDOW_PER_MPS) continue;
      if (this.deps.signals?.controlsLane(state.path) && (this.deps.signals.color(other.path) !== 'green'
        || !this.exitRoom(other.car, other, this.paths[other.next]!))) continue;
      if (this.deps.signals?.controlsLane(state.path) && this.yieldToOncoming(state, connector, other)) return false;
      if (other.waitT > state.waitT + FIRST_COME_MARGIN) return false;
      if (entitled) continue;
      if (lane.rank > connector.rank) return false;
      if (lane.rank === connector.rank && has(connector.rightOf, other.next)) return false;
    }
    return true;
  }

  private exitRoom(t: Vehicle, state: CarState, connector: StreetPath): boolean {
    const exit = connector.succ[0];
    return exit === undefined || this.minS[exit]! >= t.halfLen + state.rear + ROOM_CLEARANCE + this.pendingLength(exit, state);
  }

  private freeExit(t: Vehicle, state: CarState, minLength: number): number {
    const options = this.paths[state.path]!.prefer;
    for (let i = 0; i < options.length; i++) {
      const id = options[i]!;
      const connector = this.paths[id]!;
      if (id === state.next || connector.kind !== 'connector' || connector.ring) continue;
      if (connector.turnRadius !== undefined && connector.turnRadius < t.wheelbase/Math.tan(t.spec.steerMax)) continue;
      if (minLength > 0 && (this.paths[connector.succ[0]!]?.length ?? 0) < minLength) continue;
      if (this.canClaim(t, state, connector)) return id;
    }
    return -1;
  }

  private yieldToOncoming(state: CarState, connector: StreetPath, other: CarState): boolean {
    const lane = this.paths[state.path]!, k = lane.fx.length - 1;
    const opposing = this.paths[other.path]!, j = opposing.fx.length - 1;
    const fx = lane.fx[k]!, fz = lane.fz[k]!;
    const ox = opposing.fx[j]!, oz = opposing.fz[j]!;
    if (ox * fx + oz * fz > -0.6) return false;
    return this.turnsLeft(connector, fx, fz) && !this.turnsLeft(this.paths[other.next]!, ox, oz);
  }

  private turnsLeft(connector: StreetPath, fx: number, fz: number): boolean {
    const exit = this.paths[connector.succ[0]!];
    return !!exit && exit.fz[0]! * fx - exit.fx[0]! * fz > 0.3;
  }

  private pendingLength(lane: number, state: CarState): number {
    let length = 0;
    for (const other of this.list) {
      if (other === state || other.path === lane) continue;
      const bound = (other.claimed >= 0 && this.paths[other.claimed]!.succ[0] === lane) || (other.held >= 0 && this.paths[other.held]!.succ[0] === lane);
      if (bound) length += other.car.halfLen + other.rear + 1;
    }
    return length;
  }

  private occupied(state: CarState, connector: StreetPath): boolean {
    for (const other of this.list) {
      if (other === state) continue;
      if (other.claimed >= 0 && this.inZone(other, other.claimed, connector, true)) return true;
      if (other.held >= 0 && other.held !== other.claimed && this.inZone(other, other.held, connector, false)) return true;
    }
    return false;
  }

  private inZone(other: CarState, held: number, connector: StreetPath, pending: boolean): boolean {
    const path = this.paths[held]!;
    let slot = -1;
    for (let i = 0; i < path.conflicts.length; i++) if (path.conflicts[i] === connector.id) { slot = i; break; }
    if (slot < 0) return false;
    const rear = this.deps.signals ? other.rear : other.car.halfLen + other.rear;
    if (other.path === held) return other.s - rear < path.zoneTo[slot]!;
    if (pending) return true;
    return other.s - rear < path.zoneTo[slot]! - path.length + 0.5;
  }

  private ringBusy(merge: number, window: number): boolean {
    let at = this.paths[merge]!.ringPrev;
    let travelled = 0;
    for (let hop = 0; hop < RING_HOPS && at >= 0 && travelled < window; hop++) {
      const seg = this.paths[at]!;
      const last = this.maxS[at]!;
      if (last >= 0 && travelled + seg.length - last < window) return true;
      travelled += seg.length;
      at = seg.ringPrev;
    }
    return false;
  }

  private advance(t: Vehicle, state: CarState, ds: number): boolean {
    state.s += ds;
    for (let path = this.paths[state.path]!; state.s >= path.length; path = this.paths[state.path]!) {
      if (state.next < 0) {
        state.s = path.length;
        t.speed = 0;
        return this.canRecycle(t);
      }
      const next = this.paths[state.next]!;
      if (next.kind === 'connector' && next.ring === null && state.claimed !== state.next) {
        state.s = path.length;
        t.speed = 0;
        return false;
      }
      this.enter(t, state, path);
    }
    return false;
  }

  private enter(t: Vehicle, state: CarState, from: StreetPath): void {
    const to = this.paths[state.next]!;
    if (from.kind === 'uturn') this.stats.uTurns++;
    if (from.merge >= 0 && to.ring) this.stats.ringIn++;
    else if (from.ring && to.kind === 'connector' && !to.ring) this.stats.ringOut++;
    if (state.claimed === state.next) {
      state.held = state.claimed;
      state.claimed = -1;
      state.waitT = 0;
    }
    state.s -= from.length;
    state.nextRoadScan = 0;
    this.assignPath(state, to.id);
    if (to.laneSlot) t.cruise = laneCruise(to, state.pace, t.spec.maxSpeed);
    state.seg = 0;
    state.boxT = 0;
    this.chooseNext(state);
    t.dir = nearestDir(to.fx[0]!, to.fz[0]!);
  }

  private chooseNext(state: CarState): void {
    state.next = this.population.next(state.path, state);
  }

  private place(t: Vehicle, state: CarState, dt: number): void {
    const path = this.paths[state.path]!;
    const last = path.xs.length - 2;
    let k = state.seg;
    while (k < last && path.cum[k + 1]! < state.s) k++;
    state.seg = k;
    const span = path.cum[k + 1]! - path.cum[k]!;
    const u = span > 0 ? clamp((state.s - path.cum[k]!) / span, 0, 1) : 0;
    const x = path.xs[k]! + (path.xs[k + 1]! - path.xs[k]!) * u;
    const z = path.zs[k]! + (path.zs[k + 1]! - path.zs[k]!) * u;
    t.decayPush(dt, t.spec.grip * 0.55);
    const keep = t.receivingShove ? 1 : Math.max(0, 1 - OFFSET_RETURN * dt);
    t.pos.x = x + (t.pos.x - state.px + t.push.x * dt) * keep;
    t.pos.y = z + (t.pos.y - state.pz + t.push.y * dt) * keep;
    state.px = x;
    state.pz = z;
    t.angle = path.angle[k]! + (path.angle[k + 1]! - path.angle[k]!) * u + state.yawErr;
    if (state.yawErr !== 0) state.yawErr = Math.abs(state.yawErr) < 1e-3 ? 0 : state.yawErr * Math.exp(-CONFIG.TRAFFIC_KNOCK_YAW_RETURN * dt);
    t.vel.set(path.fx[k]! * t.speed + t.push.x, path.fz[k]! * t.speed + t.push.y);
  }

  private drive(t: Vehicle, state: CarState, dt: number): boolean {
    const from = this.paths[state.path]!;
    const look = state.passing ? DETOUR_LOOK_BASE + DETOUR_LOOK_PER_MPS * t.speed : LANE_LOOK_BASE + LANE_LOOK_PER_MPS * t.speed;
    this.aimAt(from, state, look);
    steerViaduct(t, dt, this.aim);
    const fx = Math.sin(t.angle), fz = Math.cos(t.angle);
    t.decayPush(dt, t.spec.grip * 0.55);
    t.vel.set(fx * t.speed + t.push.x, fz * t.speed + t.push.y);
    t.pos.x += t.vel.x * dt;
    t.pos.y += t.vel.y * dt;
    if (this.advance(t, state, (fx * from.fx[state.seg]! + fz * from.fz[state.seg]!) * t.speed * dt)) return true;
    const path = this.paths[state.path]!;
    const last = path.xs.length - 2;
    let k = state.seg;
    while (k < last && path.cum[k + 1]! < state.s) k++;
    state.seg = k;
    const span = path.cum[k + 1]! - path.cum[k]!;
    const u = span > 0 ? clamp((state.s - path.cum[k]!) / span, 0, 1) : 0;
    const x = path.xs[k]! + (path.xs[k + 1]! - path.xs[k]!) * u;
    const z = path.zs[k]! + (path.zs[k + 1]! - path.zs[k]!) * u;
    state.detour = -(t.pos.x - x) * path.fz[k]! + (t.pos.y - z) * path.fx[k]!;
    state.px = t.pos.x;
    state.pz = t.pos.y;
    if (state.passing || state.detourGoal !== 0 || state.yieldGoal !== 0) return false;
    const rel = wrapAngle(t.angle - path.angle[k]! - (path.angle[k + 1]! - path.angle[k]!) * u);
    if (!path.ring && (Math.abs(state.detour) > DETOUR_DONE_LAT || Math.abs(rel) > DETOUR_DONE_YAW)) return false;
    state.detour = 0;
    state.px = x;
    state.pz = z;
    return false;
  }

  private aimAt(path: StreetPath, state: CarState, look: number, long = false): void {
    let target = path, at = state.s + look, k = state.seg;
    if (at > path.length && state.next >= 0) {
      at -= path.length;
      target = this.paths[state.next]!;
      k = 0;
    }
    if (at > target.length && target.kind === 'connector' && target.succ.length === 1) {
      at -= target.length;
      target = this.paths[target.succ[0]!]!;
      k = 0;
    }
    at = Math.min(at, target.length);
    const last = target.xs.length - 2;
    while (k < last && target.cum[k + 1]! < at) k++;
    const span = target.cum[k + 1]! - target.cum[k]!;
    const u = span > 0 ? clamp((at - target.cum[k]!) / span, 0, 1) : 0;
    const lateral = (state.passing || state.detourGoal ? state.detourGoal : target === path ? state.yieldGoal : 0) + (long ? swingAt(target, at) : 0);
    this.aim.x = target.xs[k]! + (target.xs[k + 1]! - target.xs[k]!) * u - target.fz[k]! * lateral;
    this.aim.z = target.zs[k]! + (target.zs[k + 1]! - target.zs[k]!) * u + target.fx[k]! * lateral;
  }


  private collide(t: Vehicle, state: CarState, dt: number, oldX: number, oldZ: number, oldAngle: number): void {
    const wall = placeRoadCollide(t, this.normal, undefined, oldX, oldZ, oldAngle);
    let impact = wall ? t.resolveWorldCollision(this.normal, dt) : 0;
    if (!t.trailer && !state.knocked && this.paths[state.path]!.turnRadius !== undefined) {
      state.recovery.observe(t, wall?.x ?? 0, wall?.y ?? 0, dt);
    }
    if (impact > 2) t.wallNormal.copy(this.normal);
    if (this.hitSolids(t, state)) {
      const solid = t.resolveWorldCollision(this.normal, dt);
      if (solid > impact) {
        t.wallNormal.copy(this.normal);
        impact = solid;
      }
    }
    if (impact > 2.0) {
      t.damage(impact * CONFIG.WALL_DAMAGE * 0.8);
      markWallImpact(t, impact);
      this.deps.graphics.sparks(t.pos.x, t.pos.y, 0xffffff, Math.min(10, impact));
    }
    if (t.fireTimer > 0) {
      t.fireTimer -= dt;
      if (t.fireTimer <= 0) t.alive = false;
    }
  }

  private hitSolids(t: Vehicle, state: CarState): boolean {
    const path = this.paths[state.path]!;
    const fx = Math.sin(t.angle), fz = Math.cos(t.angle);
    const reach = Math.max(0, t.halfLen - t.radius);
    const onGround = path.level === 0;
    const probe = this.probe, m = this.probeNormal;
    // The enclosing disc clears all three chassis probes on open road.
    if (this.deps.city.collideBuildings(probe.copy(t.pos), reach + t.radius, m, onGround) === null) return false;
    let nx = 0, nz = 0;
    for (let k = -1; k <= 1; k++) {
      const px = t.pos.x + fx * reach * k, pz = t.pos.y + fz * reach * k;
      if (this.deps.city.collideBuildings(probe.set(px, pz), t.radius, m, onGround) === null) continue;
      nx += m.x; nz += m.y;
      t.pos.x += probe.x - px;
      t.pos.y += probe.y - pz;
    }
    if (nx === 0 && nz === 0) return false;
    this.normal.set(nx, nz).normalize();
    return true;
  }

  private watch(t: Vehicle, state: CarState, dt: number): void {
    t.stopped = t.speed < STOPPED;
    if (this.paths[state.path]!.ring && state.waitT > 0) {
      state.queued = true;
      state.yielding = true;
    }
    const redStopped = state.red && t.stopped;
    if (redStopped && !state.redStopped) this.stats.redStops++;
    state.redStopped = redStopped;
    if (state.recovery.active) {
      t.stopT = state.boxT = 0;
      return;
    }
    t.stopT = t.stopped && !state.queued ? t.stopT + dt : 0;
    state.boxT = this.paths[state.path]!.kind !== 'lane' && t.speed < 1 && !state.yielding ? state.boxT + dt : 0;
    if (state.held >= 0 && state.path !== state.held && state.s - (this.deps.signals ? state.rear : t.halfLen + state.rear) > 0.5) state.held = -1;
  }

  private relieve(t: Vehicle, state: CarState): boolean {
    if (this.canRecycle(t)) {
      this.stats.evicted++;
      return true;
    }
    state.forceT = FORCE_SECONDS;
    this.stats.gridlocks++;
    t.stopT = 0;
    state.boxT = 0;
    return false;
  }

  private attach(t: Vehicle): CarState | null {
    const hit = this.hit;
    const radius = t.wheelbase / Math.tan(t.spec.steerMax);
    if (!nearestOnPaths(this.deps.graph, t.pos.x, t.pos.y, false, ATTACH_M, Math.sin(t.angle), Math.cos(t.angle), hit, t.roadY, radius)) return null;
    const state = this.register(t);
    this.bind(t, state, hit.path, hit.s, hit.seg);
    return state;
  }

  private leavePath(state: CarState): void {
    const occupants = this.byPath.get(state.path);
    if (occupants?.delete(state) && !occupants.size) this.byPath.delete(state.path);
  }

  private assignPath(state: CarState, path: number): void {
    this.leavePath(state);
    state.path = path;
    let occupants = this.byPath.get(path);
    if (!occupants) {
      occupants = new Set<CarState>();
      this.byPath.set(path, occupants);
    }
    occupants.add(state);
  }

  private register(t: Vehicle): CarState {
    const state = this.free.pop() ?? new CarState();
    state.car = t;
    state.rear = t.trailer ? Math.hypot(t.trailer.pos.x - t.pos.x, t.trailer.pos.y - t.pos.y) + t.trailer.halfLen : t.halfLen;
    state.slot = this.list.length;
    this.list.push(state);
    state.pace = 1;
    this.states.set(t, state);
    return state;
  }

  private rebind(t: Vehicle, state: CarState): boolean {
    const hit = this.hit;
    const radius = t.wheelbase / Math.tan(t.spec.steerMax);
    if (!nearestOnPaths(this.deps.graph, t.pos.x, t.pos.y, false, ATTACH_M, Math.sin(t.angle), Math.cos(t.angle), hit, t.roadY, radius)) return false;
    if (!state.knocked) {
      this.bind(t, state, hit.path, hit.s, hit.seg);
      return true;
    }
    const lane = this.paths[hit.path]!;
    const rel = wrapAngle(t.angle - lane.angle[hit.seg]!);
    if (Math.abs(rel) > CONFIG.TRAFFIC_KNOCK_REBIND_YAW || hit.dist > DETACH_M) return false;
    const k = hit.seg;
    const span = lane.cum[k + 1]! - lane.cum[k]!;
    const u = span > 0 ? clamp((hit.s - lane.cum[k]!) / span, 0, 1) : 0;
    const x = lane.xs[k]! + (lane.xs[k + 1]! - lane.xs[k]!) * u;
    const z = lane.zs[k]! + (lane.zs[k + 1]! - lane.zs[k]!) * u;
    this.bind(t, state, hit.path, hit.s, hit.seg);
    state.px = x;
    state.pz = z;
    state.yawErr = rel;
    return true;
  }

  private bind(t: Vehicle, state: CarState, path: number, s: number, seg: number, next?: number): void {
    const lane = this.paths[path]!;
    state.recovery.reset();
    state.forecast?.invalidate();
    state.nextRoadScan = 0;
    state.frontBlocker = null;
    this.assignPath(state, path);
    state.s = s;
    state.seg = seg;
    state.waitT = 0; state.boxT = 0; state.forceT = 0;
    state.claimed = -1; state.held = -1;
    state.red = false; state.redStopped = false;
    state.detour = 0; state.detourGoal = 0; state.blockedT = 0; state.passing = null;
    state.yieldGoal = state.curbTarget = state.nextCurbScan = 0;
    t.sirenLatched = false;
    state.px = t.pos.x;
    state.pz = t.pos.y;
    state.ringExit = -1;
    state.knocked = false;
    state.yawErr = 0;
    state.next = next ?? this.population.next(path, state);
    t.dir = nearestDir(lane.fx[seg]!, lane.fz[seg]!);
    t.lane = 0;
  }

  private bubble(player: Vehicle): TrafficBubble {
    const speed = Math.hypot(player.vel.x, player.vel.y);
    return {
      x: player.pos.x, z: player.pos.y,
      fx: speed > 1 ? player.vel.x / speed : Math.sin(player.angle),
      fz: speed > 1 ? player.vel.y / speed : Math.cos(player.angle),
      approach: clamp(MIN_APPROACH + speed * 2, MIN_APPROACH, MAX_APPROACH),
    };
  }

  private inApproach(x: number, z: number, bubble: TrafficBubble, margin: number): boolean {
    const dx = x - bubble.x, dz = z - bubble.z;
    const ahead = dx * bubble.fx + dz * bubble.fz;
    return ahead >= -margin && ahead <= bubble.approach + margin
      && Math.abs(dz * bubble.fx - dx * bubble.fz) <= APPROACH_HALF_WIDTH + margin;
  }

  private inside(x: number, z: number, bubble: TrafficBubble, margin: number): boolean {
    const dx = x - bubble.x, dz = z - bubble.z;
    return dx * dx + dz * dz <= (MIN_APPROACH + margin) ** 2
      || this.inApproach(x, z, bubble, margin) || this.deps.graphics.inView(x, z, CAMERA_MARGIN + margin);
  }

  private demoteOutside(bubble: TrafficBubble): number {
    let reserve = this.deps.graphics.spawnCamera instanceof MountainCamera ? ORBIT_RESERVE_SLOTS : 0;
    const { cars, inView } = this.deps;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const state = this.list[i]!;
      const c = state.population;
      const t = state.car;
      if (!c || !this.population.switchable(c) || !t.alive || t.keep) continue;
      const path = this.paths[state.path]!;
      if (path.kind !== 'lane' || state.claimed >= 0 || state.held >= 0 || t.fireTimer > 0) continue;
      if (this.inside(t.pos.x, t.pos.y, bubble, EXIT_MARGIN)) continue;
      if ((t.pos.x - bubble.x) ** 2 + (t.pos.y - bubble.z) ** 2 <= (ORBIT_RESERVE_RADIUS + EXIT_MARGIN) ** 2) {
        reserve--;
        continue;
      }
      const tr = t.trailer;
      if (tr && inView(tr.pos.x, tr.pos.y)) continue;
      const index = cars.indexOf(t);
      if (index < 0) { this.drop(t); continue; }
      this.population.demote(c, state.path, state.s, state.seg, state.next, t.speed);
      state.population = null;
      this.stats.demoted++;
      if (tr) {
        const trailerIndex = cars.indexOf(tr);
        if (trailerIndex >= 0) this.recycleAt(trailerIndex);
      }
      this.recycleAt(cars.indexOf(t));
    }
    return reserve;
  }

  private promoteNearby(player: Vehicle, visible: Visible, budget: number, count: number, bubble: TrafficBubble, ctx?: StreetTrafficContext, reserve = 0): void {
    const { cars, graphics } = this.deps;
    const initial = !ctx;
    const waitingForCamera = initial && (!graphics.spawnCamera || !graphics.inView(player.pos.x, player.pos.y, 0));
    const max = Math.min(budget, CONFIG.MAX_TRAFFIC);
    let warm: PopulationCar | undefined;
    let warmDistance = ORBIT_RESERVE_RADIUS ** 2;
    const candidates = this.candidates;
    candidates.length = 0;
    for (const c of this.population.cars) {
      if (c.car || !this.population.switchable(c)) continue;
      if (c.identity && !trafficAvailable(c.type, c.identity.availabilityRoll, this.hour)) continue;
      const path = this.paths[c.path]!;
      if (path.kind !== 'lane' || path.terminal || path.portalBound && !placePath(path) || heavyBarred(path, c.type)) continue;
      const d2 = (c.x - player.pos.x) ** 2 + (c.z - player.pos.y) ** 2;
      if (d2 > BUBBLE_SEARCH_RANGE ** 2) continue;
      if (c.type === 'bavarian' && c.identity?.livery === VEHICLE_PAINTS.bavarian.length) {
        this.deps.vehicleFactory.bavarianPrewarm.approach(graphics);
      }
      if (waitingForCamera) {
        if (!visible(c.x, c.z) && d2 > INITIAL_FILL_RANGE ** 2) continue;
      } else if (!this.inside(c.x, c.z, bubble, 0)) {
        if (reserve > 0 && c.type !== 'semi' && d2 < warmDistance) {
          warm = c;
          warmDistance = d2;
        }
        continue;
      }
      if (!initial && graphics.inView(c.x, c.z, 0)) continue;
      candidates.push(c);
    }
    const distance = (c: PopulationCar): number => (c.x - player.pos.x) ** 2 + (c.z - player.pos.y) ** 2;
    const priority = (c: PopulationCar): number => {
      if (initial) return 0;
      const lane = this.paths[c.path]!;
      const dx = c.x - player.pos.x, dz = c.z - player.pos.y;
      const vx = lane.fx[c.seg]! * c.speed - player.vel.x;
      const vz = lane.fz[c.seg]! * c.speed - player.vel.y;
      if (graphics.inView(c.x + vx, c.z + vz, 3)) return -1;
      if (dx * vx + dz * vz < 0) return 0;
      return this.inApproach(c.x, c.z, bubble, 0) ? 1 : 2;
    };
    candidates.sort((a, b) => priority(a) - priority(b) || distance(a) - distance(b));
    for (const c of candidates) {
      if (cars.length >= max || count <= 0) break;
      if (c.type === 'semi' && cars.length + 2 > max) continue;
      if (this.promote(c, player, ctx)) count--;
    }
    if (warm && count > 0 && cars.length < max - ORBIT_RESERVE_SLOTS) this.promote(warm, player, ctx);
  }

  private promote(c: PopulationCar, player: Vehicle, ctx?: StreetTrafficContext): boolean {
    const { cars, graphics, spawner, sensors } = this.deps;
    const path = this.paths[c.path]!;
    if (path.kind !== 'lane') return false;
    const spec = CONFIG.VEHICLES[c.type];
    const front = spec.len * 0.5;
    const rear = c.type === 'semi' ? SEMI_TRAIN_LEN - front : front;
    const margin = junctionMargin(path.length, front, rear);
    if (margin < 0 || c.s < rear + margin || path.length - c.s < front + Math.min(margin, STOP_MARGIN)) return false;
    if (c.type === 'semi' && path.deadBound && !placePath(path)) return false;
    const fx = Math.sin(c.angle), fz = Math.cos(c.angle);
    const halfWidth = spec.wid * 0.5;
    const tr = c.type === 'semi' ? trailerCenter(c.x, c.z, c.angle) : null;
    const lift = placePath(path) ? spec.hgt + Math.abs(path.ys[c.seg]! - player.roadY) : 0;
    const visible = (x: number, z: number): boolean => !!ctx && graphics.inView(x, z, Math.hypot(SEMI_TRAILER_LEN * 0.5, halfWidth) + lift);
    if (ctx && (graphics.inView(c.x, c.z, Math.hypot(front, halfWidth) + lift) || tr && visible(tr.x, tr.z))) return false;
    if (Math.hypot(c.x - player.pos.x, c.z - player.pos.y) < CONFIG.TRAFFIC_SPAWN_CLEAR + rear + player.halfLen) return false;
    const blocks = (v: Vehicle): boolean => this.blocksAdmission(v, c, fx, fz, front, rear, halfWidth);
    if (cars.some(blocks) || blocks(player)) return false;
    if (ctx) {
      sensors.fillNeighbors(c.x, c.z, ADMISSION_NEIGHBORS, ctx);
      if (sensors.neighbors.some(blocks)) return false;
    }
    const t = spawner.makeCar(c.x, c.z, nearestDir(fx, fz), visible, c.angle, c.type, c.identity?.livery);
    if (!t) return false;
    if (!c.identity && t.type === 'bavarian' && t.color === BAVARIAN_SPECIAL) {
      this.deps.vehicleFactory.bavarianPrewarm.approach(graphics);
    }
    t.streetId = c.identity?.source;
    const pace = path.laneSlot ? 1 + (Math.random() * 2 - 1) * LANE_PACE_JITTER : 1;
    if (path.laneSlot) t.cruise = laneCruise(path, pace, spec.maxSpeed);
    t.speed = Math.min(c.speed, t.cruise, path.speedLimit);
    t.vel.set(fx * t.speed, fz * t.speed);
    const state = this.register(t);
    state.pace = pace;
    this.bind(t, state, c.path, c.s, c.seg, c.next);
    // respawn() zeroes roadY and the mesh renders before this car's first step; a stacked street seats from roadY.
    t.deckLevel = path.level;
    const k = c.seg, run = path.cum[k + 1]! - path.cum[k]! || 1;
    t.roadY = path.ys[k]! + (path.ys[k + 1]! - path.ys[k]!) * (c.s - path.cum[k]!) / run;
    rideStreetDeck(t);
    followTrailer(t);
    const { lampMatTail, lampMatBrake } = this.deps.vehicleFactory;
    t.syncMesh(lampMatTail, lampMatBrake);
    t.trailer?.syncMesh(lampMatTail, lampMatBrake);
    state.population = c;
    this.population.promote(c, t);
    this.stats.spawned++;
    this.stats.promoted++;
    return true;
  }

  private blocksAdmission(v: Vehicle, c: PopulationCar, fx: number, fz: number, front: number, rear: number, halfWidth: number): boolean {
    const dx = v.pos.x - c.x, dz = v.pos.y - c.z;
    if (dx * dx + dz * dz > ADMISSION_NEIGHBORS ** 2) return false;
    const forward = Math.sin(v.angle) * fx + Math.cos(v.angle) * fz;
    const across = Math.cos(v.angle) * fx - Math.sin(v.angle) * fz;
    const width = v.spec.wid * 0.5;
    if (Math.abs(dz * fx - dx * fz) > halfWidth + Math.abs(across) * v.halfLen + Math.abs(forward) * width + 0.5) return false;
    const extent = Math.abs(forward) * v.halfLen + Math.abs(across) * width;
    const along = dx * fx + dz * fz;
    const speed = v.vel.x * fx + v.vel.y * fz;
    const reaction = along < 0 ? Math.max(0, speed - c.speed) : Math.max(0, c.speed - speed);
    const gap = 4 + reaction * 1.25 + reaction * reaction / 12;
    return along > -rear - extent - gap && along < front + extent + gap;
  }
}
