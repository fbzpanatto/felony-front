import { PilotRadio } from './pilot-radio';
import { pilotStart } from './pursuit-pilot';
import type { PoliceRecorder } from './police-recorder';
import { approachSeconds, backupApproach, needsBackup, remoteBackup } from './pursuit-pressure';
import { FootPursuit } from '../foot-pursuit';
import type { SightLines } from '../../graphics/sight-lines';
import { CONFIG } from '../../../models/constants';
import { variantFor } from '../../vehicles/factory/vehicle-mix';
import type { PoliceState } from '../../../models/types';
import { clamp, lerp, TAU } from '../../../models/utils';
import { Vehicle } from '../../../models/vehicle';
import { updateVehicleSupport } from '../../game/vehicle-support';
import { nearestOnPaths, type PathHit, type StreetPath } from '../../traffic/street/lane-graph';
import { flashSiren } from '../siren';
import { HUD_PRIORITY, type PoliceContext } from '../model';
import { StreetSense } from './street-sense';
import { StreetContainment } from './street-containment';
import { buildCopClasses, pickCopClass, type CopClasses } from './street-cop-class';
import { inSpawnCone, isHeadOn } from './street-head-on';
import { StreetWallSight } from './street-wall-sight';
import { StreetCop } from './street-cop';
import type { StreetPoliceStats, StreetPoliceDeps } from './street-police-deps';
import { StreetNavigation } from './street-navigation';
import { StreetPassing } from './street-passing';
import { StreetRoadblock } from './street-roadblock';
import { StreetTeam } from './street-team';
import { StreetDriver } from './street-driver';
import { HIDDEN_R, ROUTE_HEADING_SPEED } from './street-driving-limits';

export type { StreetPoliceStats, StreetPoliceDeps } from './street-police-deps';
const SPAWN_SNAP_M = 18;
const SPAWN_CLEAR_M = 7;
const SPAWN_BASE_S = 2.6;
const SPAWN_PER_HEAT_S = 0.35;
const SPAWN_MIN_S = 0.7;
const HEAT_UNITS_GAIN = 1.9;
const MIN_WANTED = 2;
const BACKUP_DELAY_S = 2, BACKUP_COOLDOWN_S = 6;
const QUEUE_CAP = 32;
const COP_COLOR = 0x161b2e;
const EXPLOSION_COLOR = 0x3d6bff;
const EXPLOSION_POWER = 16;

export class StreetPolice {
  readonly stats: StreetPoliceStats = { spawned: 0, despawned: 0, recycled: 0, reverses: 0, destroyed: 0 };
  readonly sense: StreetSense;
  readonly headOn: Vehicle[] = [];
  readonly classes: CopClasses;
  get topCap(): number { return CONFIG.VEHICLES.interceptor.maxSpeed; }

  private readonly team = new StreetTeam();
  private readonly containment = new StreetContainment();
  private readonly list: StreetCop[] = [];
  private recorder?: PoliceRecorder;
  private startPilot = false;
  private radio?: PilotRadio;
  private readonly states = new Map<Vehicle, StreetCop>();
  private readonly free: StreetCop[] = [];
  private readonly queue = new Float64Array(QUEUE_CAP);
  private queued = 0;
  private spawnTimer = 0;
  private reinforcementCd = 0;
  private unopposedTime = 0;
  private hot = false;
  private readonly hit: PathHit = { path: 0, s: 0, dist: 0, seg: 0 };
  private readonly navigation: StreetNavigation;
  private readonly passing: StreetPassing;
  private readonly driver: StreetDriver;
  private readonly roadblock: StreetRoadblock;
  private readonly foot: FootPursuit;

  constructor(private readonly deps: StreetPoliceDeps) {
    this.foot = new FootPursuit(deps.city, (car, ride, ctx) => this.changeCar(car, ride, ctx));
    this.classes = buildCopClasses();
    this.sense = new StreetSense(deps.city);
    const walls = new StreetWallSight(deps.city);
    const aim = { x: 0, z: 0 };
    this.navigation = new StreetNavigation(deps, this.classes, this.sense, this.list, walls, this.containment, aim);
    this.passing = new StreetPassing(deps, this.states, walls, this.navigation, aim);
    this.roadblock = new StreetRoadblock(deps, walls);
    this.driver = new StreetDriver(deps, this.navigation, this.passing, this.containment, this.sense, walls, this.stats, aim);
  }

  useGraph(graph = this.deps.graph, sameWorld = false): void {
    if (graph === this.navigation.graph) return;
    this.unopposedTime = 0;
    if (!sameWorld) {
      this.roadblock.reset();
      this.driver.interception.reset();
      this.driver.hazardClose = false;
      this.containment.reset();
    }
    this.navigation.useGraph(graph, sameWorld);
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
  report(x: number, z: number): void {
    if (!this.recorder?.solo || this.startPilot) this.sense.report(x, z);
  }
  bustPressure(x: number, z: number, radius: number): number {
    if (this.navigation.solo && this.list[0]?.seenAge !== 0) return 0;
    return this.sense.bustPressure(this.list, x, z, radius);
  }

  witnessCrime(x: number, z: number, radius: number = CONFIG.COP_PATROL_DETECT): boolean {
    if (this.navigation.solo && this.list[0]?.seenAge !== 0) return false;
    return this.sense.witnessCrime(this.list, x, z, radius);
  }
  setRecorder(recorder?: PoliceRecorder): void {
    if (this.radio) this.deps.air?.reset();
    this.radio = recorder?.mode === 'solo-air' ? new PilotRadio() : undefined;
    this.recorder = recorder;
    this.startPilot = !!recorder?.solo && !this.navigation.solo;
    this.navigation.solo = !!recorder?.solo;
    if (this.navigation.solo) {
      this.foot.clear(this.deps.scene);
      this.roadblock.reset();
      this.containment.reset();
      this.driver.interception.reset();
      this.driver.hazardClose = false;
      this.navigation.flank.reset();
      this.navigation.searchSplit = null;
      this.deps.air?.reset();
      this.deps.pit?.reset();
      this.queued = this.spawnTimer = this.unopposedTime = 0;
    }
    for (const sc of this.list) sc.trace = recorder?.create();
  }
  clear(): void {
    this.recorder?.clearLive();
    this.foot.clear(this.deps.scene);
    for (const sc of this.list) {
      sc.car.dispose(this.deps.scene);
      this.free.push(sc);
    }
    this.list.length = 0;
    this.states.clear();
    this.deps.cops.length = 0;
    this.queued = 0;
    this.spawnTimer = this.reinforcementCd = this.unopposedTime = 0;
    this.hot = false;
    this.navigation.reset();
    this.roadblock.reset();
    this.driver.interception.reset();
    this.driver.hazardClose = false;
    this.containment.reset();
    this.headOn.length = 0;
    this.sense.reset();
    this.deps.pit?.reset();
    this.deps.air?.reset();
  }
  update(dt: number, ctx: PoliceContext): void {
    const heat = ctx.heat;
    this.headOn.length = 0;
    this.navigation.playerTop = ctx.playerBaseTop;
    if (heat === 0 && ctx.patrol !== true) {
      if (this.hot || this.list.length > 0) this.clear();
      return;
    }
    if (heat > 0) this.hot = true;
    else if (this.hot) {
      this.hot = false;
      this.sense.anchorAge = Infinity;
      this.queued = 0;
    }
    if (this.navigation.solo && this.recorder && !this.recorder.solo) {
      if (this.radio) this.deps.air?.reset();
      this.radio = undefined;
      this.navigation.solo = this.startPilot = false;
    }
    const solo = this.navigation.solo;
    if (this.startPilot && heat > 0) {
      this.startPilot = false;
      const start = !ctx.onFoot && pilotStart(this.navigation.graph, ctx.player, this.deps.city, (x, z) => this.crowded(ctx, x, z));
      if (start) {
        for (const sc of this.list.slice()) this.stow(sc);
        this.makeCop(start.x, start.z, start.lane, start.s, start.k, heat);
      }
    }
    if (solo && this.list.length > 1) {
      const keep = this.list.reduce((a, b) => a.car.pos.distanceToSquared(ctx.player.pos) <= b.car.pos.distanceToSquared(ctx.player.pos) ? a : b);
      for (const sc of this.list.slice()) if (sc !== keep) this.stow(sc);
    }
    const groundSight = this.sense.perceive(dt, this.list, ctx.player, heat, ctx.onFoot === true, ctx.hidden === true, solo);
    this.foot.update(dt, ctx, this.deps.cops, this.deps.scene);
    if (this.foot.seesPlayer && !groundSight) this.sense.observe(ctx.player, dt, ctx.onFoot === true);
    const ground = groundSight || this.foot.seesPlayer;
    const air = this.deps.air;
    if (!solo || this.radio) air?.tick(dt, ctx, heat, this.sense, this.deps.esc(), ground, this.radio);
    this.radio?.update(ctx, this.sense, this.navigation.graph, ground, !!air?.hasLock());
    this.deps.pit?.tick(dt, ctx.player);
    this.navigation.route(dt, heat, ctx.frameTime);
    this.navigation.recordTrail(ctx.player, heat > 0 && !ctx.onFoot && !ctx.hidden && this.sense.anchorAge < CONFIG.COP_TRAIL_SIGHT_GRACE);
    this.spawnTick(dt, ctx, heat);
    if (!solo) this.coordinate(dt, ctx, heat);
    this.stepAll(dt, ctx, heat);
    this.recorder?.capture(dt, ctx, this.list, this.navigation, this.sense, !!air?.hasLock(),
      this.roadblock.close, this.driver.interception.unit, this.containment.front, this.radio, air);
    if (heat < 1 || ctx.onFoot === true) return;
    for (const sc of this.list) if (sc.car.alive && isHeadOn(sc.car, ctx.player)) this.headOn.push(sc.car);
  }

  private coordinate(dt: number, ctx: PoliceContext, heat: number): void {
    const pit = this.list.some(unit => unit.pitArmed) || (this.deps.pit?.pinT ?? 0) > 0;
    const interception = this.driver.interception;
    this.roadblock.update(dt, ctx, this.navigation.graph, this.sense.anchorAge === 0,
      pit || !!interception.unit || !!this.containment.front);
    this.driver.hazardClose = this.roadblock.close;
    if (this.roadblock.close || pit || interception.unit) this.containment.reset();
    else this.containment.update(this.list, ctx, this.deps.esc(), dt);
    interception.update(dt, this.list, ctx, this.roadblock.close || pit || !!this.containment.front);
    this.team.update(this.list, ctx, dt, this.roadblock.close || pit || !!interception.unit || (heat >= 5 && !!this.containment.front),
      this.navigation.flank.unit, this.navigation);
    this.navigation.splitSearch(heat);
    this.navigation.flank.update(dt, this.navigation, this.sense, this.list, heat < 2 || !!ctx.hidden || !!ctx.onFoot ||
      this.roadblock.close || pit || !!interception.unit || !!this.containment.front);
  }

  private spawnTick(dt: number, ctx: PoliceContext, heat: number): void {
    if (heat > 0 && heat < 1 && !this.sense.trailCold()) { this.unopposedTime = 0; return; }
    const esc = this.deps.esc();
    const trailHot = !this.sense.trailCold();
    const extra = trailHot ? Math.floor(esc.extraUnits * clamp((heat - 1) / (CONFIG.COP_EXTRA_FULL_HEAT - 1), 0, 1)) : 0;
    const reserved = this.foot.withoutCar;
    const reserve = !this.navigation.solo && heat >= CONFIG.UNLOCK.swat && !ctx.onFoot ? 1 : 0;
    const wanted = this.navigation.solo ? 1 : heat < 1 ? CONFIG.COP_PATROL_UNITS : clamp(Math.floor(heat * HEAT_UNITS_GAIN) + extra, MIN_WANTED, esc.units - reserve);
    const occupied = this.list.length + reserved;
    const remote = reserve && occupied >= wanted &&
      !ctx.hidden && this.sense.anchorAge === 0 && this.sense.observedVelocity.lengthSq() >= 14 ** 2 &&
      needsBackup(this.list, this.navigation, this.sense, heat);
    this.unopposedTime = remote || this.unopposedTime < 0 ? this.unopposedTime + dt : 0;
    this.reinforcementCd -= dt;
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && (occupied < wanted || this.unopposedTime >= BACKUP_DELAY_S)) {
      const full = occupied >= Math.min(esc.units, wanted + 1);
      const late = full && this.unopposedTime >= 4 && this.navigation.field.valid && !this.navigation.field.pending
        ? remoteBackup(this.list, this.navigation, this.sense) : undefined;
      if ((!full || late) && this.spawnNear(ctx, heat, late)) this.unopposedTime = remote ? -BACKUP_COOLDOWN_S : 0;
      this.spawnTimer = Math.max(SPAWN_MIN_S, SPAWN_BASE_S - heat * SPAWN_PER_HEAT_S);
    }
    for (let i = this.queued - 1; i >= 0; i--) {
      this.queue[i] -= dt;
      if (this.queue[i] > 0) continue;
      if (this.list.length + reserved < wanted) this.spawnNear(ctx, heat);
      this.queue[i] = this.queue[--this.queued]!;
    }
  }

  private spawnNear(ctx: PoliceContext, heat: number, late?: StreetCop): boolean {
    if (!late && this.list.length >= this.deps.esc().units) return false;
    if (late && !this.deps.hidden(late.car.pos.x, late.car.pos.y, HIDDEN_R, late.car.roadY)) return false;
    const { anchor } = this.sense;
    const player = ctx.player;
    const far = CONFIG.DESPAWN - CONFIG.COP_SPAWN_MARGIN;
    const moving = player.vel.lengthSq() > ROUTE_HEADING_SPEED ** 2;
    const hx = moving ? player.vel.x : Math.sin(player.angle), hz = moving ? player.vel.y : Math.cos(player.angle);
    const hl = Math.hypot(hx, hz) || 1;
    const behind = Math.atan2(hz, hx) + Math.acos(CONFIG.COP_SPAWN_AHEAD_COS);
    const arc = TAU - 2 * Math.acos(CONFIG.COP_SPAWN_AHEAD_COS);
    const ahead = heat >= CONFIG.UNLOCK.swat && this.reinforcementCd <= 0 && this.list.length >= 2 &&
      !ctx.onFoot && !ctx.hidden && !player.onViaduct && !player.flatTires && this.sense.anchorAge === 0 &&
      this.sense.observedVelocity.lengthSq() >= 14 ** 2 && Math.abs(player.steer) < 0.15;
    const rank = heat >= 1 && this.navigation.field.valid && !this.navigation.field.pending;
    let best: { x: number; z: number; lane: StreetPath; s: number; k: number; reinforcement: boolean; eta: number } | undefined;
    for (let attempt = ahead ? -1 : 0; attempt <= CONFIG.COP_SPAWN_TRIES; attempt++) {
      const reinforcement = attempt < 0;
      const ang = heat >= 1 ? behind + Math.random() * arc : Math.random() * TAU;
      const dist = lerp(CONFIG.SPAWN_MIN, CONFIG.SPAWN_MAX, Math.random());
      const lead = CONFIG.COP_SPAWN_AHEAD_FAR + clamp(hl, 14, 40);
      const onTrail = attempt === CONFIG.COP_SPAWN_TRIES;
      const approach = onTrail ? this.navigation.trail.behind(dist)
        : reinforcement && player.onPlaceRoad ? backupApproach(this.navigation, this.sense, lead) : undefined;
      if (onTrail && !approach) break;
      const rx = approach?.x ?? anchor.x + (reinforcement ? hx / hl * lead : Math.cos(ang) * dist);
      const rz = approach?.z ?? anchor.y + (reinforcement ? hz / hl * lead : Math.sin(ang) * dist);
      const fx = approach?.fx ?? hx / hl, fz = approach?.fz ?? hz / hl;
      const heading = reinforcement ? -1 : onTrail ? 1 : 0;
      if (!nearestOnPaths(this.navigation.graph, rx, rz, true, approach ? 6 : SPAWN_SNAP_M,
        heading * fx, heading * fz, this.hit, approach?.y)) continue;
      const lane = this.navigation.paths[this.hit.path]!;
      if (lane.terminal || lane.portalBound) continue;
      const k = this.hit.seg, span = lane.cum[k + 1]! - lane.cum[k]!;
      const u = span > 0 ? (this.hit.s - lane.cum[k]!) / span : 0;
      const x = lane.xs[k]! + (lane.xs[k + 1]! - lane.xs[k]!) * u, z = lane.zs[k]! + (lane.zs[k + 1]! - lane.zs[k]!) * u;
      const dpc = Math.hypot(x - player.pos.x, z - player.pos.y);
      if (reinforcement && (lane.level || lane.ring || dpc < CONFIG.COP_SPAWN_AHEAD_FAR ||
        lane.fx[k]! * fx + lane.fz[k]! * fz > -0.9)) continue;
      if (dpc > far || dpc < CONFIG.SPAWN_MIN) continue;
      if (heat >= 1 && dpc < CONFIG.COP_SPAWN_AHEAD_FAR && inSpawnCone(x, z, player.pos.x, player.pos.y, hx / hl, hz / hl)) continue;
      const y = lerp(lane.ys[k]!, lane.ys[k + 1]!, u);
      if (!this.deps.hidden(x, z, HIDDEN_R, y) || this.crowded(ctx, x, z)) continue;
      const eta = rank ? approachSeconds(this.navigation, lane.id, this.hit.s, 24) : dpc / 24;
      if (!Number.isFinite(eta) || (best && best.eta <= eta)) continue;
      best = { x, z, lane, s: this.hit.s, k, reinforcement, eta };
      if (!rank || eta < 5) break;
    }
    if (!best || (late && best.eta >= 18)) return false;
    if (late) {
      this.stats.despawned++;
      this.stow(late);
    }
    this.makeCop(best.x, best.z, best.lane, best.s, best.k, heat, best.reinforcement);
    if (heat >= 1) {
      const sc = this.list.at(-1)!, { lane, k } = best;
      sc.car.speed = Math.min(lane.speedLimit, this.navigation.railSpeed(sc));
      sc.car.vel.set(lane.fx[k]! * sc.car.speed, lane.fz[k]! * sc.car.speed);
    }
    if (best.reinforcement) this.reinforcementCd = 22;
    return true;
  }

  private crowded(ctx: PoliceContext, x: number, z: number): boolean {
    if (!ctx.forEachVehicleInto) return false;
    this.passing.neighbors.length = 0;
    ctx.forEachVehicleInto(x, z, this.passing.neighbors, SPAWN_CLEAR_M);
    return this.passing.neighbors.length > 0;
  }

  private makeCop(x: number, z: number, lane: StreetPath, s: number, seg: number, heat: number, reinforcement = false): void {
    const { pool, scene, vehicleFactory } = this.deps;
    const cls = this.navigation.solo ? this.classes.medium : reinforcement ? this.classes.heavy : heat >= 1 ? pickCopClass(this.classes, (this.deps.classRoll ?? Math.random)(), this.navigation.playerTop, heat) : this.classes.medium;
    const spec = heat >= 1 ? cls.pursuitSpec : cls.patrolSpec;
    let car: Vehicle;
    let at = pool.length - 1;
    while (at >= 0 && pool[at]!.type !== cls.type) at--;
    if (at >= 0) {
      car = pool[at]!;
      pool[at] = pool[pool.length - 1]!;
      pool.pop();
      car.spec = spec;
      this.driver.tyres.forget(car);
      car.respawn();
    } else {
      car = new Vehicle('police', cls.type, COP_COLOR, { customSpec: spec, police: true, variant: variantFor(cls.type) });
      vehicleFactory.createMesh(car, scene);
    }
    car.kind = 'patrol';
    car.pos.set(x, z);
    car.angle = lane.angle[seg]!;
    updateVehicleSupport(car);
    car.stun = 0;
    car.contact = 0;
    car.pursuing = false;
    car.fireTimer = -1;
    const sc = this.free.pop() ?? new StreetCop();
    sc.conflict.reset();
    sc.trace = this.recorder?.create();
    sc.car = car;
    sc.shove.reset(car);
    sc.coverExit = -1;
    sc.shortcutWait = 0;
    sc.cornering = sc.trackingRoad = false;
    sc.bendScan = sc.tacticT = 0;
    sc.pitReady = false;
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
    sc.wallScan = sc.wallContact = 0;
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
    sc.support = sc.wing = sc.reactionT = 0;
    sc.close = true;
    this.list.push(sc);
    this.states.set(car, sc);
    this.deps.cops.push(car);
    this.navigation.bind(sc, lane.id, s, seg);
    car.syncMesh(vehicleFactory.lampMatTail, vehicleFactory.lampMatBrake);
    this.stats.spawned++;
  }

  canTakeCruiser(car: Vehicle): boolean {
    const sc = this.states.get(car);
    return !!sc && !sc.borrowed && this.foot.parked.has(car) && !car.isBlock && !car.instanceId &&
      car.alive && car.hp > 0 && car.fireTimer < 0 && Math.abs(car.speed) < 1 && car.vel.lengthSq() < 1;
  }

  takeCruiser(car: Vehicle): boolean {
    const sc = this.states.get(car);
    if (!sc || !this.canTakeCruiser(car)) return false;
    this.foot.loseCar(car, (ride, ctx) => {
      sc.slot = this.list.length;
      this.list.push(sc);
      this.deps.cops.push(ride);
      this.boardCivilian(sc, ride, ctx);
    });
    if (this.containment.front === sc) this.containment.front = undefined;
    this.unlist(sc, false);
    sc.shove.reset(car);
    flashSiren(car, 0, false);
    car.pursuing = car.parked = car.braking = false;
    car.kind = '';
    car.temporaryPolice = true;
    car.role = 'player';
    return true;
  }

  private changeCar(car: Vehicle, ride: Vehicle, ctx: PoliceContext): void {
    const sc = this.states.get(car);
    const index = this.deps.cops.indexOf(car);
    if (!sc || index < 0 || !ctx.traffic) return;
    flashSiren(car, 0, false);
    if (!sc.borrowed) car.temporaryPolice = true;
    car.pursuing = false;
    car.kind = '';
    car.role = 'traffic';
    car.parked = true;
    ctx.traffic.list().push(car);

    sc.shove.reset(car);
    this.states.delete(car);
    this.deps.cops[index] = ride;
    this.boardCivilian(sc, ride, ctx);
  }

  private boardCivilian(sc: StreetCop, ride: Vehicle, ctx: PoliceContext): void {
    ctx.traffic!.extractCar(ride);
    ride.role = 'police';
    this.deps.vehicleFactory.attachCivilianSiren(ride);
    ride.mesh.visible = true;
    ride.kind = 'patrol';
    ride.speed = 0;
    ride.vel.set(0, 0);
    ride.stopped = false;
    ride.justStolen = false;
    sc.coverExit = -1;
    sc.shortcutWait = 0;
    sc.cornering = sc.trackingRoad = false;
    sc.bendScan = sc.tacticT = 0;
    sc.pitReady = false;
    this.states.set(ride, sc);
    sc.conflict.reset();
    sc.trace = this.recorder?.create();
    sc.car = ride;
    sc.borrowed = true;
    sc.onRail = false;
    sc.rebindT = sc.stuckT = sc.jamT = sc.reverseT = sc.escapeT = 0;
    sc.turnSide = 0;
    sc.threePoint.cancel();
    sc.queueRecovery = sc.passing = false;
  }

  private unlist(sc: StreetCop, recycle = true): void {
    if (this.navigation.flank.unit === sc) this.navigation.flank.reset();
    if (this.driver.interception.unit === sc) this.driver.interception.cancel();
    if (this.navigation.searchSplit?.unit === sc) this.navigation.searchSplit = null;
    const last = this.list.pop()!;
    if (last !== sc) { this.list[sc.slot] = last; last.slot = sc.slot; }
    this.states.delete(sc.car);
    if (recycle) this.free.push(sc);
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
    if (heat <= 0 || (heat < 1 && this.sense.trailCold())) over = this.list.length - CONFIG.COP_PATROL_UNITS;
    this.assignClose(heat, player);
    if (this.navigation.solo && this.list.length) {
      const sc = this.list[0]!;
      sc.support = sc.wing = sc.reactionT = 0;
      sc.coverExit = -1;
      sc.boxing = sc.pitArmed = sc.pitReady = false;
      sc.close = true;
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const sc = this.list[i]!;
      const c = sc.car;
      if (!c.alive) { this.destroy(sc); continue; }
      const dx = c.pos.x - player.pos.x, dz = c.pos.y - player.pos.y;
      const d2 = dx * dx + dz * dz;
      const cull = over > 0 && d2 > CONFIG.RUSH_CULL_DIST * CONFIG.RUSH_CULL_DIST;
      // A unit left behind gives its place in the pursuit to one that can still reach it.
      const behind = dx * player.vel.x + dz * player.vel.y < 0;
      const pursuing = heat > 0 && (this.navigation.solo || (c.onPlaceRoad && !behind || heat < 1) && !this.sense.trailCold()) && !this.foot.parked.has(c);
      if ((cull || (!pursuing && d2 > CONFIG.DESPAWN * CONFIG.DESPAWN))
        && this.deps.hidden(c.pos.x, c.pos.y, HIDDEN_R, c.roadY)) {
        if (cull) over--;
        this.stats.despawned++;
        this.stow(sc);
        continue;
      }
      if (this.foot.parked.has(c)) {
        c.speed = 0;
        c.vel.set(0, 0);
        continue;
      }
      if (this.driver.stepCop(sc, dt, ctx, heat, Math.sqrt(d2))) this.stow(sc);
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
      if (!c.alive || sc.mode !== 'chase' || sc === front || sc === this.navigation.flank.unit ||
        c.stun > 0 || sc.jamT > 0.5 || sc.turnSide || sc.queueRecovery) { sc.rankD = Infinity; continue; }
      sc.rankD = c.pos.distanceTo(player.pos) - (sc.close ? CONFIG.COP_CLOSE_STICKY_M : 0);
    }
    for (const sc of list) {
      let nearer = 0;
      for (const other of list) if (other.rankD < sc.rankD) nearer++;
      sc.close = Number.isFinite(sc.rankD) && nearer < CONFIG.COP_CLOSE_UNITS;
    }
  }

}
