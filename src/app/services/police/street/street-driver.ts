import { followingReturn } from './pursuit-junction';
import * as THREE from 'three';
import { CONFIG } from '../../../models/constants';
import { StreetReturnPlanner } from './street-return-planner';
import { stopProfile, turnSpeedFor } from '../../../models/drive-math';
import { clamp, lerp, wrapAngle } from '../../../models/utils';
import { StreetTyres } from '../../game/street-tyres';
import { axleGrip, terrainSpeedScale } from '../../../models/vehicle-physics';
import type { Vehicle } from '../../../models/vehicle';
import { updateVehicleSupport } from '../../game/vehicle-support';
import { levelProbes } from '../../game/place-support';
import { WorldHit } from '../../game/world-hit';
import type { AimPoint } from '../../traffic/car-step-motion';
import { holdStop, steeringLook } from '../../traffic/street/street-driver';
import { scanVehicleGaps } from '../../traffic/scan-passes';
import { clearVehiclePath } from '../clear-vehicle-path';
import { backoutHeading, backoutSide, civilianAtNose, easePast } from './queue-backout';
import { flashSiren } from '../siren';
import type { PoliceContext } from '../model';
import type { StreetSense } from './street-sense';
import { boxSpacing, StreetContainment, TACTIC_PERIOD } from './street-containment';
import { canOverlap, coverTurn, flankAim, teamSpeed } from './street-team';
import { StreetInterception } from './street-interception';
import { railView } from './traffic-conflict';
import { SHOVE_SPEED } from './street-shove';
import { StreetTurnaround, TURNAROUND_SPEED, TURNAROUND_STEER_SPEED } from './street-turnaround';
import { pressureSpeed, pursuitBrake, slideRecovery } from './pursuit-driving';
import { StreetWallSight, WALL_SCAN_PERIOD } from './street-wall-sight';
import type { StreetCop } from './street-cop';
import type { StreetPoliceStats, StreetPoliceDeps } from './street-police-deps';
import type { StreetNavigation } from './street-navigation';
import type { StreetPassing } from './street-passing';
import { LOOK_BASE, LOOK_PER_MPS, REBIND_EVERY, HIDDEN_R, GAP_LOOK_MIN, GAP_ENTRY_MIN, MIN_CURV } from './street-driving-limits';

const SEEN_AGE = 0.25;
const LOST_RECYCLE_S = 4;
const HOLD_M = 8;
const HOLD_GAIN = 0.8;
const STUCK_SPEED = 1;
const STUCK_WANT = 5;
const STUCK_S = 1.2;
const REVERSE_S = 1.7;
const QUEUE_REVERSE_S = 2.3;
const REVERSE_SPEED = 7;
const REVERSE_CHECK_M = 8;
const NOSE_ROOM = 2.5;
const CORNER_PAD = 0.6;
const RETRY_S = 0.3;
const CLEAR_PASS_SPEED = 12;
const ESCAPE_S = 0.55;
const REAR_YIELD_SPEED = 10;
const RECYCLE_S = 10;
const OFFRAIL_SPEED = 12;
const DISTANT_SUSPENSION_M = 42;
const EFFECT_M = 110;
const FOLLOW_SPEED = 3;

export class StreetDriver {
  readonly interception = new StreetInterception();
  hazardClose = false;
  private readonly returns: StreetReturnPlanner;
  private readonly hitWorld: WorldHit;
  private readonly probe = new THREE.Vector2();
  private readonly probeN = new THREE.Vector2();
  private readonly controls = { steer: 0, throttle: 0, brake: 0, reverseThrottle: 1, handbrake: false };
  readonly tyres: StreetTyres;
  private readonly tacticAim: AimPoint = { x: 0, z: 0 };

  constructor(
    private readonly deps: StreetPoliceDeps,
    private readonly navigation: StreetNavigation,
    private readonly passing: StreetPassing,
    private readonly containment: StreetContainment,
    private readonly sense: StreetSense,
    private readonly walls: StreetWallSight,
    private readonly stats: StreetPoliceStats,
    private readonly aim: AimPoint,
  ) {
    this.tyres = deps.city.tyres?.street ?? new StreetTyres();
    this.hitWorld = new WorldHit(deps.city, true);
    this.returns = new StreetReturnPlanner(new StreetTurnaround(deps.city), sense, containment, walls, passing.neighbors);
  }

  private trail(sc: StreetCop, vPlayer: number): number {
    if (this.navigation.solo) return HOLD_M;
    const base = lerp(sc.cls.trailMin, sc.cls.trailMax, 0.5 + 0.5 * Math.sin(sc.trailPhase));
    const scaled = HOLD_M + (base - HOLD_M) * clamp(vPlayer / CONFIG.COP_TRAIL_FULL_SPEED, 0, 1);
    return sc.close ? scaled : Math.max(scaled, CONFIG.COP_CLOSE_M + CONFIG.COP_CLOSE_PAD_M);
  }

  stepCop(sc: StreetCop, dt: number, ctx: PoliceContext, heat: number, dist: number): boolean {
    const c = sc.car;
    levelProbes(c);
    sc.trailPhase += dt * sc.trailRate;
    if (c.stun > 0) c.stun -= dt;
    sc.trace?.begin();
    this.pickMode(sc, dt, heat);
    if (!sc.borrowed) c.spec = sc.mode === 'patrol' ? sc.cls.patrolSpec : sc.cls.pursuitSpec;
    sc.escapeT = Math.max(0, sc.escapeT - dt);
    c.pursuing = sc.mode === 'chase';
    this.navigation.pilot?.update(sc, this.navigation, ctx, this.walls, this.deps.city, dist);
    const alongside = this.navigation.pilot?.alongside(sc, ctx, dist, this.walls, this.deps.city, this.navigation.field.target);
    const wake = !this.navigation.solo && !this.hazardClose && this.interception.unit !== sc && this.navigation.flank.unit !== sc &&
      this.containment.front !== sc && sc.coverExit < 0 && this.navigation.wake.join(sc, ctx);
    let followRoute = wake || coverTurn(sc, this.navigation) || followingReturn(sc, this.navigation);
    if (alongside && (ctx.player.pos.x - c.pos.x) * Math.sin(c.angle) +
        (ctx.player.pos.y - c.pos.y) * Math.cos(c.angle) < 0) {
      sc.onRail = true;
      sc.trackingRoad = false;
      followRoute = true;
    }
    if (alongside || followRoute || this.interception.unit === sc || this.navigation.flank.unit === sc) {
      sc.rearTime = 0;
      sc.rearYield = false;
    } else {
      this.returns.trackRearContact(sc, dt, ctx);
      if (this.returns.fasterByRoad(sc, this.navigation)) {
        sc.rearTime = 0;
        followRoute = true;
      } else this.returns.pickTurnaround(sc, dt, ctx, this.navigation);
    }
    if (followRoute) sc.direct = sc.radioAim = false;
    else this.navigation.pickDirect(sc, dist, ctx, dt);
    sc.cornering = false;
    if (this.interception.unit === sc && !sc.direct) this.interception.cancel('perda de perseguição direta');
    // On the player's line it still holds its lane. The nearest one is often the wrong arm of a junction.
    const bound = sc.onRail || wake && sc.trackingRoad;
    if (!sc.turnSide && !bound && !sc.direct && !sc.queueRecovery && sc.mode !== 'reverse' && sc.escapeT <= 0) this.navigation.rebind(sc, dt);
    else if (bound && this.navigation.rerouteDue(sc)) this.navigation.chooseNext(sc);
    this.navigation.followTrail(sc);
    this.plan(sc, dt, ctx, dist, alongside, wake);
    if (sc.mode === 'chase' && !sc.turnSide && !sc.weaving && !sc.shove?.easing && ctx.forEachVehicleInto && sc.want > 0) {
      const passing = sc.passing ? sc.bendPass?.target : undefined;
      sc.want = Math.min(sc.want, sc.conflict.speedLimit(c, this.passing.neighbors, ctx, sc.want, passing,
        railView(sc, this.navigation.paths)));
    } else sc.conflict.reset();
    sc.trace?.speed(sc.want, 'conflito de tráfego');
    sc.aimX = this.aim.x;
    sc.aimZ = this.aim.z;
    const stop = this.navigation.patrolStop(sc);
    if (stop < Infinity) sc.want = Math.min(sc.want, stopProfile(stop - 0.1, c.spec.brake));
    sc.trace?.speed(sc.want, 'parada de patrulha');
    if (c.stun > 0) sc.want = 0;
    sc.trace?.speed(sc.want, 'atordoamento');
    const recycle = !sc.turnSide && this.track(sc, dt);
    if (sc.mode === 'reverse' && sc.desire > 0) this.planReverse(sc, ctx);
    sc.trace?.speed(sc.want, 'ré');
    this.move(sc, dt);
    this.deps.pit?.step(sc, dt, ctx.player, heat, this.deps.esc(), sc.mode === 'chase' && sc.pitReady);
    this.finish(sc, dt, ctx, heat, dist);
    if (sc.mode === 'reverse' || sc.turnSide || sc.queueRecovery) sc.trackingRoad = false;
    if (sc.onRail || sc.trackingRoad) this.navigation.follow(sc, dt);
    return recycle;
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
    if (heat <= 0) { sc.mode = 'patrol'; return; }
    if (heat < 1 && this.sense.anchorAge > 0 && !this.sense.trailCold()) { sc.mode = 'search'; return; }
    const sense = this.sense;
    sc.mode = sc.seenAge < SEEN_AGE || sense.anchorAge < CONFIG.COP_MEMORY ? 'chase' : sense.trailCold() ? 'patrol' : 'search';
  }

  private plan(sc: StreetCop, dt: number, ctx: PoliceContext, dist: number, alongside = false, wake = false): void {
    const c = sc.car;
    const player = ctx.player;
    sc.shove?.beginFrame(c, dt);
    const wasBoxing = sc.boxing;
    const pursuingPit = sc.pitReady;
    sc.tacticT = Math.max(0, sc.tacticT - dt);
    sc.boxing = false;
    sc.pitReady = false;
    if (sc.mode === 'reverse') {
      this.planReverse(sc, ctx);
      sc.trace?.speed(sc.want, 'ré');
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
      this.passing.scan.blocker = null;
      sc.trace?.speed(sc.want, 'retorno');
      return;
    }
    const braking = this.navigation.flank.unit !== sc && !this.hazardClose && this.interception.unit !== sc && this.returns.brakeForPass(sc, ctx);
    const passLook = this.passing.observe(sc, ctx);
    if (sc.shove?.easing && sc.queueRecovery && sc.mode === 'chase') {
      const speed = easePast(sc, sc.shove.easing, this.aim);
      if (speed) {
        sc.predicting = sc.direct = sc.passing = sc.squeezing = false;
        sc.offset = 0;
        sc.want = sc.desire = speed;
        sc.trace?.speed(speed, 'empurrão');
        return;
      }
      sc.shove.easing = undefined;
      sc.queueRecovery = false;
      sc.rebindT = 0;
    }
    if (wake && !braking && this.navigation.wake.drive(sc, ctx, this.navigation, this.passing.neighbors, this.walls, this.deps.city, this.aim)) {
      sc.trackingRoad ||= sc.onRail;
      sc.onRail = sc.passing = sc.squeezing = sc.predicting = false;
      sc.offset = 0;
      sc.trace?.speed(sc.want, 'rastro');
      return;
    }
    if (braking && !sc.onRail) {
      const look = 8 + c.speed * c.speed / (2 * pursuitBrake(c, sc.grip));
      this.aim.x = c.pos.x + Math.sin(c.angle) * look;
      this.aim.z = c.pos.y + Math.cos(c.angle) * look;
      sc.predicting = false;
      sc.want = TURNAROUND_SPEED;
    } else if (sc.escapeT > 0 || (sc.rearYield && !sc.onRail)) {
      sc.predicting = false;
      sc.want = sc.rearYield ? REAR_YIELD_SPEED : REVERSE_SPEED;
      this.aim.x = c.pos.x + Math.sin(c.angle) * 8;
      this.aim.z = c.pos.y + Math.cos(c.angle) * 8;
    } else if (sc.direct) {
      if (sc.radioAim) dist = c.pos.distanceTo(this.sense.anchor);
      this.navigation.predictAim(sc, dist, ctx);
      const cap = this.navigation.chaseCap(sc);
      if (this.interception.unit === sc) {
        sc.want = c.type === 'swat' ? cap : Math.min(cap, c.speed);
      } else if (sc.support && !(sc.support === 1 && c.onPlaceRoad && sc.close) && !sc.radioAim && sc.seenAge === 0 && !sc.grassPursuit && !sc.queueRecovery) {
        sc.want = teamSpeed(sc, dist, player.groundSpeed(), cap, dt);
        sc.trace?.speed(sc.want, 'formação');
      } else if (c.type === 'swat' && !ctx.onFoot && !ctx.hidden && !sc.radioAim) {
        sc.want = cap;
      } else if ((c.onPlaceRoad || this.navigation.solo) && sc.close && !sc.radioAim && !ctx.onFoot && !ctx.hidden && !sc.queueRecovery &&
        !sc.passing && !sc.squeezing && (player.pos.x - c.pos.x) * Math.sin(c.angle) + (player.pos.y - c.pos.y) * Math.cos(c.angle) > dist * 0.7) {
        sc.want = pressureSpeed(c, player, dist, sc.grip, cap);
      } else {
        const vPlayer = (sc.radioAim ? this.sense.observedVelocity : player.vel).length();
        sc.want = ctx.onFoot && dist < HOLD_M ? 0 : clamp(vPlayer + (dist - this.trail(sc, vPlayer)) * HOLD_GAIN, 0, cap);
      }
    } else if (sc.onRail) {
      sc.predicting = sc.mode === 'chase' && this.navigation.field.valid && this.navigation.field.target === this.navigation.interceptPath
        && Number.isFinite(this.navigation.field.cost[sc.path]) && this.sense.observedVelocity.lengthSq() > 0 && this.sense.anchorAge < 1;
      sc.want = this.navigation.railSpeed(sc);
      sc.cornering = this.navigation.cornering(sc, sc.want);
      const base = c.onPlaceRoad ? steeringLook(c) : LOOK_BASE + LOOK_PER_MPS * Math.abs(c.speed);
      const look = this.navigation.pilot?.look(sc, base) ?? base;
      this.navigation.aimRail(sc, look, this.passing.neighbors);
      if (!c.onViaduct && sc.next >= 0 && this.navigation.railAimDistance > this.navigation.paths[sc.path]!.length - sc.s &&
        !this.walls.clearPath(c, this.aim.x, this.aim.z, c.spec.wid / 2, true)) this.navigation.aimRail(sc, Math.min(look, LOOK_BASE), this.passing.neighbors);
    } else {
      sc.predicting = false;
      if ((this.navigation.pilot ?? this.navigation.trail).contraflow.plan(sc, this.navigation, ctx, dist, this.walls, this.deps.city)) {
        sc.trace?.speed(sc.want, 'contramão');
      } else {
        this.navigation.offRailAim(sc);
        sc.want = !c.onPlaceRoad ? OFFRAIL_SPEED :
          sc.queueRecovery && sc.passing && !this.passing.scan.blocker ? CLEAR_PASS_SPEED : TURNAROUND_SPEED;
      }
    }
    sc.trace?.speed(sc.want, sc.cornering ? 'curva' : braking ? 'retorno' : sc.direct ? 'aproximação' : 'navegação');
    if (alongside && !sc.direct) {
      const ahead = (player.pos.x - c.pos.x) * Math.sin(c.angle) + (player.pos.y - c.pos.y) * Math.cos(c.angle);
      const pace = ahead > 0 ? pressureSpeed(c, player, dist, sc.grip, sc.want) : Math.max(0, player.speed - 4);
      sc.want = Math.min(sc.want, pace);
      sc.trace?.speed(sc.want, 'acompanhar');
    }
    if (braking && !sc.cornering) sc.want = Math.min(sc.want, TURNAROUND_SPEED);
    if (sc.rearTime > 0) sc.want = Math.min(sc.want, sc.rearYield ? REAR_YIELD_SPEED : this.returns.approachLimit(sc));
    sc.trace?.speed(sc.want, sc.rearTime > 0 ? 'recuo' : 'retorno');
    sc.desire = sc.want;
    const pursuing = sc.mode === 'chase' && !braking && !this.hazardClose && this.interception.unit !== sc &&
      this.containment.front !== sc && this.navigation.flank.unit !== sc;
    this.passing.limitByLeader(sc, dt, ctx, passLook, pursuing);
    sc.trace?.speed(sc.want, 'veículo à frente');
    const leader = this.passing.scan.blocker;
    if (this.interception.unit === sc && (sc.passing || sc.squeezing || (leader && leader !== player))) {
      this.interception.cancel('veículo ou ultrapassagem');
    }
    const resumePush = !this.navigation.solo && sc.queueRecovery && sc.seenAge === 0 && !braking && !this.hazardClose &&
      !sc.support && !sc.pitArmed && !wasBoxing && !pursuingPit && !sc.rearYield && c.speed <= SHOVE_SPEED &&
      Math.cos(c.angle - sc.passAngle) > 0.97 && this.navigation.flank.unit !== sc && this.interception.unit !== sc;
    if (leader && !sc.cornering && ctx.forEachVehicleInto && sc.mode === 'chase' && !sc.passing && !sc.squeezing && (!sc.queueRecovery || resumePush) &&
      !sc.rearTime && !sc.escapeT && !ctx.hidden && !ctx.onFoot && sc.desire > SHOVE_SPEED && this.passing.scan.gap <= GAP_ENTRY_MIN &&
      !sc.pitArmed && !sc.boxing && sc.shove?.tryPush(c, leader, this.passing.neighbors, this.walls, this.deps.city, dt, sc.desire)) {
      if (resumePush) { sc.queueRecovery = false; sc.rebindT = 0; }
      sc.want = sc.desire = sc.shove.speed;
      sc.trace?.speed(sc.want, 'bulldozer');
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
    if (!this.navigation.solo && !braking && sc.direct && !sc.radioAim && !sc.passing && !sc.squeezing && !sc.queueRecovery && !ctx.onFoot && !ctx.hidden && c.stun <= 0) {
      if (this.interception.unit === sc) {
        const prior = sc.want;
        this.interception.plan(sc, player, this.tacticAim);
        if (this.tacticPathClear(c, this.tacticAim)) {
          this.aim.x = this.tacticAim.x;
          this.aim.z = this.tacticAim.z;
          sc.predicting = false;
        } else {
          sc.want = prior;
          this.interception.cancel('trajeto obstruído');
        }
      } else if (!this.hazardClose && !this.interception.unit && (this.containment.front === sc || pursuingPit || !sc.tacticT)) {
        this.planTactic(sc, ctx, wasBoxing);
        if (!sc.pitReady) sc.tacticT = TACTIC_PERIOD;
      }
    }
    if (!braking && !this.hazardClose && !this.interception.unit && !this.containment.front && !sc.cornering && !sc.pitArmed &&
      flankAim(sc, player, this.tacticAim, this.navigation) && this.tacticPathClear(c, this.tacticAim)) {
      this.aim.x = this.tacticAim.x;
      this.aim.z = this.tacticAim.z;
      if (!leader && canOverlap(sc, player)) {
        sc.want = Math.min(this.navigation.chaseCap(sc), Math.max(sc.want, player.speed + 2));
      }
    }
    sc.trace?.speed(sc.want, sc.boxing ? 'cerco' : this.interception.unit === sc ? 'interceptação' : 'tática');
    const blocker = this.passing.scan.blocker;
    const roomToTurn = !blocker || this.passing.scan.gap > 1 ||
      Math.abs((blocker.pos.x - c.pos.x) * Math.cos(c.angle) - (blocker.pos.y - c.pos.y) * Math.sin(c.angle))
        > (blocker.spec.wid + c.spec.wid) * 0.5;
    const clearPass = sc.passing && roomToTurn && clearVehiclePath(c, this.passing.neighbors, this.aim.x, this.aim.z, sc.direct);
    if (clearPass || sc.direct) {
      const x = this.aim.x - c.pos.x, z = this.aim.z - c.pos.y;
      const lateral = Math.abs(x * Math.cos(c.angle) - z * Math.sin(c.angle));
      const behind = x * Math.sin(c.angle) + z * Math.cos(c.angle) < 0;
      const curvature = behind ? Math.tan(c.spec.steerMax) / c.wheelbase : 2 * lateral / Math.max(1, x * x + z * z);
      sc.want = Math.min(clearPass ? sc.desire : sc.want, turnSpeedFor(1 / Math.max(MIN_CURV, curvature), c.spec.maxLateralG));
      sc.trace?.speed(sc.want, clearPass && sc.want === sc.desire ? 'passagem livre' : 'raio de curva');
    }
    if (ctx.forEachVehicleInto && sc.mode === 'chase' && Math.abs(c.speed) < STUCK_WANT) {
      const lead = 1 + c.speed * c.speed / (2 * c.spec.brake);
      const other = civilianAtNose(c, this.passing.neighbors, lead);
      if (other) {
        this.passing.scan.blocker = other;
        sc.want = 0;
        sc.trace?.speed(0, 'obstáculo');
      }
    }
  }

  private planTactic(sc: StreetCop, ctx: PoliceContext, wasBoxing: boolean): void {
    const player = ctx.player, c = sc.car;
    const fx = Math.sin(player.angle), fz = Math.cos(player.angle);
    const aim = this.tacticAim;
    if (this.containment.front === sc) {
      const along = (c.pos.x - player.pos.x) * fx + (c.pos.y - player.pos.y) * fz;
      const spacing = boxSpacing(player);
      const lead = Math.max(spacing, along + 6);
      aim.x = player.pos.x + fx * lead;
      aim.z = player.pos.y + fz * lead;
      if (!this.tacticPathClear(c, aim)) {
        sc.trace?.cancel('cerco · trajeto obstruído');
        this.containment.front = undefined;
        return;
      }
      sc.boxing = true;
      sc.predicting = false;
      sc.want = Math.min(sc.want, Math.max(CONFIG.COP_BOX_CRAWL, player.speed + (spacing - along) * CONFIG.COP_BOX_CLOSE_GAIN));
      if (!wasBoxing && sc.warnT <= 0) {
        sc.warnT = CONFIG.COP_WARN_BOX;
        sc.warnHorn = true;
      }
    } else {
      const pit = this.deps.pit;
      if (!pit || !sc.cls.pit) return sc.trace?.decision('pit', 'classe');
      if (!sc.close || this.containment.front) return sc.trace?.decision('pit', 'outra função');
      if (this.passing.scan.blocker && this.passing.scan.blocker !== player) return sc.trace?.decision('pit', 'veículo à frente');
      const side = (c.pos.x - player.pos.x) * fz - (c.pos.y - player.pos.y) * fx >= 0 ? 1 : -1;
      let speed = pit.approach(sc, player, ctx.heat, aim, side);
      if (speed === undefined) return;
      if (!this.tacticPathClear(c, aim)) {
        if (sc.pitArmed) return sc.trace?.decision('pit', 'trajeto obstruído');
        speed = pit.approach(sc, player, ctx.heat, aim, -side);
        if (speed === undefined || !this.tacticPathClear(c, aim)) return sc.trace?.decision('pit', 'trajeto obstruído');
      }
      sc.want = clamp(speed, 0, c.spec.maxSpeed);
      sc.trace?.decision('pit', 'aproximação');
      sc.pitReady = true;
    }
    this.aim.x = aim.x;
    this.aim.z = aim.z;
  }

  private tacticPathClear(c: Vehicle, aim: AimPoint): boolean {
    const steps = Math.max(1, Math.ceil(Math.hypot(aim.x - c.pos.x, aim.z - c.pos.y) / 2));
    for (let i = 1; i < steps; i++) {
      if (!this.deps.city.isOnRoad(c.pos.x + (aim.x - c.pos.x) * i / steps, c.pos.y + (aim.z - c.pos.y) * i / steps, 0)) return false;
    }
    return (c.onViaduct || this.walls.clearPath(c, aim.x, aim.z, c.spec.wid / 2, false, steps)) &&
      this.deps.city.isOnRoad(aim.x, aim.z, 0) && clearVehiclePath(c, this.passing.neighbors, aim.x, aim.z, true);
  }

  private planReverse(sc: StreetCop, ctx: PoliceContext): void {
    const c = sc.car, fx = Math.sin(c.angle), fz = Math.cos(c.angle);
    const scan = this.passing.scan;
    this.passing.neighbors.length = 0;
    ctx.forEachVehicleInto?.(c.pos.x, c.pos.y, this.passing.neighbors, GAP_LOOK_MIN);
    scan.gap = Infinity;
    scan.blocker = null;
    scan.reach = GAP_LOOK_MIN;
    scan.rearGap = Infinity;
    scanVehicleGaps(this.passing.neighbors, c, scan, fx, fz);
    let free = Math.min(scan.rearGap, REVERSE_CHECK_M);
    const radius = c.spec.wid / 2;
    for (let d = 0.5; d <= free; d += 0.5) {
      const back = c.halfLen - radius + d;
      const px = c.pos.x - fx * back, pz = c.pos.y - fz * back;
      if (!c.onViaduct && (this.walls.blocked(c, px, pz, radius) ||
        this.deps.city.collideSignals(this.probe.set(px, pz), radius, this.probeN) !== null)) { free = d - 0.5; break; }
    }
    if (sc.queueRecovery) {
      // What it stopped for lies on its own heading, which need not be the way it means to leave.
      const ahead = scan.gap;
      scan.gap = Infinity;
      scanVehicleGaps(this.passing.neighbors, c, scan, Math.sin(sc.passAngle), Math.cos(sc.passAngle));
      if (sc.reverseT === QUEUE_REVERSE_S) sc.tight = free + Math.max(0, scan.gap) < GAP_ENTRY_MIN;
      const heading = backoutHeading(sc, sc.tight);
      this.aim.x = c.pos.x + Math.sin(heading) * 8;
      this.aim.z = c.pos.y + Math.cos(heading) * 8;
      if (Math.min(ahead, scan.gap) >= GAP_ENTRY_MIN && !civilianAtNose(c, this.passing.neighbors, NOSE_ROOM, CORNER_PAD)) sc.reverseT = 0;
    } else {
      this.aim.x = c.pos.x + 10 * (fx + fz * sc.escapeSide);
      this.aim.z = c.pos.y + 10 * (fz - fx * sc.escapeSide);
    }
    sc.want = -Math.min(REVERSE_SPEED, Math.sqrt(2 * c.spec.accel * Math.max(0, free - 0.3)));
    sc.desire = 0;
    sc.predicting = false;
    if (free <= 0.3 && c.speed >= -0.4) {
      sc.reverseT = 0;
      const close = sc.queueRecovery && civilianAtNose(c, this.passing.neighbors, NOSE_ROOM, CORNER_PAD);
      if (close) sc.shove.ease(close);
    }
  }

  private track(sc: StreetCop, dt: number): boolean {
    const c = sc.car;
    const reversing = sc.mode === 'reverse';
    const wallStop = sc.wallLimit < STUCK_SPEED;
    const blocked = !reversing && c.stun <= 0 && ((sc.mode === 'patrol' ? sc.want : sc.desire) > STUCK_WANT || !!sc.shove?.easing) && c.groundSpeed() < STUCK_SPEED;
    sc.stuckT = blocked ? sc.stuckT + dt : 0;
    if (blocked || reversing) sc.jamT += dt;
    else if (c.speed > FOLLOW_SPEED) { sc.jamT = 0; sc.escapeSide = 0; }
    const wedged = sc.wallContact >= 0.18 && sc.mode === 'chase' && !sc.boxing && !sc.pitArmed &&
      this.interception.unit !== sc && c.stun <= 0 && c.groundSpeed() < FOLLOW_SPEED;
    const noseBlocked = wedged || blocked && sc.stuckT >= 0.35 && (wallStop || (!c.onViaduct &&
      this.walls.blocked(c, c.pos.x + Math.sin(c.angle) * c.halfLen,
        c.pos.y + Math.cos(c.angle) * c.halfLen, c.spec.wid / 2)));
    const stopped = this.passing.scan.blocker;
    const retry = sc.queueRecovery && !!stopped && Math.cos(stopped.angle - c.angle) < 0 ? RETRY_S : 0.65;
    const queueBlocked = blocked && sc.stuckT >= retry && !!stopped && stopped.groundSpeed() < STUCK_SPEED;
    const jammed = noseBlocked || queueBlocked || sc.stuckT > STUCK_S, roomBehind = this.passing.scan.rearGap > 0.3;
    if (jammed && (roomBehind || sc.mode === 'chase' && civilianAtNose(c, this.passing.neighbors, NOSE_ROOM, CORNER_PAD))) {
      sc.wallContact = 0;
      const lastSide = sc.escapeSide;
      sc.escapeSide = 0;
      if (noseBlocked) {
        const dx = Math.sin(c.angle), dz = Math.cos(c.angle);
        const side = lastSide ? -lastSide : (this.aim.x - c.pos.x) * dz >= (this.aim.z - c.pos.y) * dx ? 1 : -1;
        for (const sign of [side, -side]) {
          if (this.passing.laneOpen(c, c.pos.x, c.pos.y, sign * dz, -sign * dx, dx, dz, 0, c.spec.len) === 1) {
            sc.escapeSide = sign;
            break;
          }
        }
      }
      const leader = this.passing.scan.blocker ?? civilianAtNose(c, this.passing.neighbors, NOSE_ROOM, CORNER_PAD);
      sc.queueRecovery = sc.mode === 'chase' && !!leader && (!noseBlocked || leader.role === 'traffic') && this.passing.neighbors.includes(leader);
      if (sc.queueRecovery && leader) {
        sc.onRail = false;
        sc.passAngle = Math.abs(Math.cos(leader.angle - c.angle)) > 0.5 ? leader.angle : c.angle;
        if (Math.cos(sc.passAngle - c.angle) < 0) sc.passAngle += Math.PI;
        sc.passLine = -Math.cos(sc.passAngle) * leader.pos.x + Math.sin(sc.passAngle) * leader.pos.y;
        // Changing sides halfway gives back the angle already won.
        sc.escapeSide = backoutSide(sc, leader, this.passing, lastSide);
      }
      sc.turnSide = 0;
      sc.onRail = false;
      sc.stuckT = 0;
      // A car that only meets a corner leaves the way ahead open.
      const civilian = sc.queueRecovery && !noseBlocked && leader?.role === 'traffic' ? leader : undefined;
      if (civilian && (!roomBehind || !civilianAtNose(c, this.passing.neighbors, NOSE_ROOM) && Math.cos(civilian.angle - c.angle) < 0)) sc.shove.ease(civilian);
      else if (roomBehind) {
        sc.reverseT = sc.queueRecovery ? QUEUE_REVERSE_S : REVERSE_S;
        sc.mode = 'reverse';
        this.stats.reverses++;
      }
    }
    const lost = !sc.onRail && !sc.direct && sc.mode !== 'patrol' && !c.onViaduct && !this.deps.city.isOnRoad(c.pos.x, c.pos.y, 0);
    sc.lostT = lost ? sc.lostT + dt : 0;
    if (!lost) sc.roadOk = false;
    const lostDue = sc.lostT > LOST_RECYCLE_S;
    if (this.navigation.solo || sc.jamT <= RECYCLE_S && !lostDue) return false;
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
    const terrain = this.tyres.step(this.deps.city, c, dt);
    const grip = axleGrip(terrain.road);
    const offroad = 1 - grip;
    sc.grip = grip;
    if (sc.want < 0 || !(sc.wallScan > 0)) {
      sc.wallLimit = this.walls.speedLimit(c, this.aim, sc.want, grip, this.navigation.solo && sc.onRail && !sc.passing);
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
    const braking = (c.spec.brake || CONFIG.BRAKE_DECEL) * terrain.road.brakeGrip * dt;
    this.controls.brake = braking > 0 ? clamp((c.speed - target) / braking, 0, 1) : 0;
    sc.trace?.finish(target, sc.wallLimit, this.controls);
    c.step(dt, this.controls, true, c.roadGrade, terrain);
    holdStop(c,target,terrain);
  }

  private finish(sc: StreetCop, dt: number, ctx: PoliceContext, heat: number, dist: number): void {
    const c = sc.car;
    const { audio, graphics, vehicleFactory } = this.deps;
    updateVehicleSupport(c);
    this.tyres.settle(c, dt);
    const impact = this.hitWorld.resolve(c, dt);
    if (sc.mode !== 'chase' || sc.turnSide || c.groundSpeed() >= FOLLOW_SPEED) sc.wallContact = 0;
    else sc.wallContact = Math.max(0, sc.wallContact + (impact > 0 ? dt : -dt * 0.25));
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
      audio.horn?.(dist, 1, c.type);
    }
    if (dist < EFFECT_M) c.drawEffects(graphics);
  }
}
