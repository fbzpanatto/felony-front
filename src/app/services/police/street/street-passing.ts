import { CONFIG } from '../../../models/constants';
import { DRIVE_SIDE } from '../../../models/road-profile';
import { clamp } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import type { AimPoint } from '../../traffic/car-step-motion';
import { scanVehicleGaps, VERT_GATE } from '../../traffic/scan-passes';
import type { ConsolidatedScan } from '../../traffic/sensors';
import { clearVehiclePath } from '../clear-vehicle-path';
import type { PoliceContext } from '../model';
import { releaseDepartingCar } from './traffic-release';
import { corridorOffset } from './pursuit-driving';
import { canTakeOver, delayed, reservedShift, yieldsTo } from './pursuit-priority';
import { alongsideTraffic, bendPassClear, canPassBend, scanBend } from './bend-pass';
import type { StreetPath } from '../../traffic/street/lane-graph';
import { laneAhead } from './lane-ahead';
import { CorridorPoint } from './pursuit-corridor';
import type { StreetWallSight } from './street-wall-sight';
import type { StreetCop } from './street-cop';
import type { StreetPoliceDeps } from './street-police-deps';
import type { StreetNavigation } from './street-navigation';
import { GAP_LOOK_MIN, GAP_ENTRY_MIN, REBIND_EVERY } from './street-driving-limits';
import { GAP_BRAKE_SHARE, OVERTAKE_RATE, SCAN_MAX, SoloPass } from './solo-pass';
import { TeamBendPass } from './team-bend-pass';

const OVERTAKE_SLOWER = 2;
const TEAMMATE_PASS_SLOWER = 4;
const GAP_LOOK_PER_MPS = 1.4;
const PASS_ALIGNMENT_S = 0.8;
const GAP_LEFT_M = 9;
const GAP_RIGHT_M = 5;
const GAP_OWN_M = 0.6;
const GAP_PASS_EXTRA = 12;
const GAP_CURB_BIAS = 2.5;
const GAP_PAD = 0.5;
const SQUEEZE_SPEED = 12;
const WALL_PASS_SPEED = 5;
const WALL_PASS_MARGIN = 0.42;
const GAP_ONCOMING_BIAS = 1.5;
const GAP_ONCOMING_LOOK = 1.5;
const GAP_ENTRY_BASE = 12;
const GAP_ENTRY_PER_MPS = 0.5;
const GAP_REAR_M = 2;
const GAP_INSET_MAX = 0.8;
const GAP_CARS = 32;
const SCAN_REACH_MIN = 8;
const SCAN_REACH_BASE = 6;
const SCAN_REACH_PER_MPS = 1.6;
const SCAN_PAD = 20;

export class StreetPassing {
  readonly neighbors: Vehicle[] = [];
  private readonly at = new CorridorPoint();
  private readonly gapLo = new Float64Array(GAP_CARS);
  private readonly gapHi = new Float64Array(GAP_CARS);
  readonly scan: ConsolidatedScan = {
    gap: Infinity, blocker: null, reach: 0,
    laneGapLeft: Infinity, laneGapRight: Infinity, rearGap: Infinity, exitClear: true, boxClear: true,
  };

  constructor(
    private readonly deps: StreetPoliceDeps,
    private readonly states: ReadonlyMap<Vehicle, StreetCop>,
    private readonly walls: StreetWallSight,
    private readonly navigation: StreetNavigation,
    private readonly aim: AimPoint,
  ) {}

  observe(sc: StreetCop, ctx: PoliceContext): number {
    const c = sc.car, scan = this.scan;
    const v = Math.abs(c.speed);
    const look = Math.max(GAP_LOOK_MIN, v * GAP_LOOK_PER_MPS);
    scan.gap = Infinity; scan.blocker = null; scan.rearGap = Infinity; scan.laneGapLeft = Infinity; scan.laneGapRight = Infinity;
    this.neighbors.length = 0;
    if (!ctx.forEachVehicleInto) return look;
    const brake = c.spec.brake * GAP_BRAKE_SHARE;
    scan.reach = Math.max(sc.mode === 'chase' ? look : SCAN_REACH_MIN, SCAN_REACH_BASE + v * SCAN_REACH_PER_MPS + (v * v) / (2 * brake)) + c.halfLen;
    ctx.forEachVehicleInto(c.pos.x, c.pos.y, this.neighbors, Math.min(SCAN_MAX, Math.max(scan.reach, look) + SCAN_PAD));
    scanVehicleGaps(this.neighbors, c, scan, Math.sin(c.angle), Math.cos(c.angle));
    return look;
  }

  limitByLeader(sc: StreetCop, dt: number, ctx: PoliceContext, look = this.observe(sc, ctx), pursuing = false): void {
    const c = sc.car;
    let target = 0;
    sc.squeezing = false;
    if (!ctx.forEachVehicleInto) sc.bendPass?.reset();
    if (ctx.forEachVehicleInto) {
      const scan = this.scan;
      const v = Math.abs(c.speed);
      const brake = c.spec.brake * GAP_BRAKE_SHARE;
      const chase = !this.navigation.solo && pursuing && sc.coverExit < 0 && !sc.pitReady && !sc.rearYield && !sc.radioAim;
      const lead = chase && sc.seenAge === 0 &&
        (c.type !== 'interceptor-c5' || sc.bendDistance > Math.max(24, v * 1.4) &&
          this.neighbors.some(other => other.role === 'traffic'));
      const lane = (this.navigation.solo || chase) && sc.onRail && !sc.direct && sc.mode === 'chase' ? this.roadAhead(sc) : undefined;
      const eligible = lane?.kind === 'lane' && !sc.queueRecovery && !sc.pitArmed &&
        !sc.boxing && !sc.rearTime && !sc.escapeT && !c.onViaduct && !ctx.onFoot && !ctx.hidden;
      const bend = chase && eligible && !lane.ring && !sc.turnSide && !sc.threePoint.active && c.onPlaceRoad &&
        c.speed > 0 && c.stun <= 0 && sc.grip >= 0.95 &&
        ctx.traffic?.forecast && (sc.bendPass?.target || sc.cornering || sc.bendDistance < Math.max(24, v * 1.5));
      if (bend && !scan.blocker && !sc.passing) scanBend(sc, lane, this.neighbors, scan, Math.min(scan.reach, look));
      if (bend && (sc.bendPass?.target || scan.blocker?.role === 'traffic')) {
        const pass = sc.bendPass ??= new TeamBendPass();
        if (pass.drive(sc, lane, scan.blocker, this.neighbors, ctx, this.walls, this.deps.city, this.aim, dt, this.states)) {
          sc.passPlan?.reset();
          if (sc.trace && scan.blocker) sc.trace.leader = { id: scan.blocker.id, role: scan.blocker.role, gap: scan.gap };
          return;
        }
      }
      if (sc.bendPass?.target) sc.bendPass.reset();
      const teamPass = lead && eligible && !sc.turnSide && !lane.ring && sc.grip >= 0.95 && Math.abs(sc.bend) <= 0.025;
      const approach = this.navigation.solo && eligible;
      const anticipate = approach || teamPass;
      if (anticipate && !sc.turnSide) releaseDepartingCar(sc, lane, this.aim, scan, this.neighbors, ctx);
      if (anticipate && v > SQUEEZE_SPEED && !scan.blocker) {
        scanBend(sc, lane, this.neighbors, scan, teamPass ? Math.min(scan.reach, look + v * PASS_ALIGNMENT_S) : look);
      }
      const blocker = this.scan.blocker;
      const ignored = blocker !== null && sc.direct && blocker === ctx.player;
      if (sc.trace && blocker && !ignored) sc.trace.leader = { id: blocker.id, role: blocker.role, gap: scan.gap };
      const along = blocker ? blocker.vel.x * Math.sin(c.angle) + blocker.vel.y * Math.cos(c.angle) : 0;
      const alignment = anticipate && blocker?.role === 'traffic' ? PASS_ALIGNMENT_S + c.spec.wid / OVERTAKE_RATE : PASS_ALIGNMENT_S;
      const passLook = sc.mode === 'chase'
        ? Math.min(scan.reach, look + alignment * Math.max(0, v - along))
        : look;
      const slowed = blocker !== null && !ignored && scan.gap < passLook && along < sc.want - OVERTAKE_SLOWER;
      // Aiming straight at the player hides the lane the pass needs: stay on it while a civil car is in the way.
      if (slowed && blocker.role === 'traffic' && c.onPlaceRoad) sc.shortcutWait = REBIND_EVERY;
      const teammate = sc.mode === 'chase' && blocker?.role === 'police' ? this.states.get(blocker) : undefined;
      const available = teammate && teammate.mode === 'chase' && !teammate.turnSide && !teammate.threePoint.active &&
        !teammate.rearYield && !teammate.boxing && !teammate.pitArmed && !teammate.pitReady;
      const stranded = available && !sc.cornering && delayed(teammate) && canTakeOver(sc, teammate);
      const heldUp = teammate && (stranded || teammate.jamT > 0.3 || (!sc.support && teammate.want < 2 && sc.want > 8 && scan.gap > 4));
      const followTurn = teammate && !heldUp && !sc.queueRecovery && !sc.passing && !sc.pitArmed && !sc.boxing &&
        along > 1 && scan.gap < passLook && Math.cos(c.angle - teammate.car.angle) > 0.55 &&
        (sc.cornering || teammate.cornering || Math.abs(teammate.car.steer) > 0.18 ||
          (sc.onRail && sc.bendDistance < Math.max(10, v * 1.2)));
      const overtake = slowed && !!teammate && !teammate.passing && teammate.mode !== 'reverse' &&
        this.navigation.chaseCap(teammate) < sc.want - TEAMMATE_PASS_SLOWER;
      const convoy = teammate && !overtake && sc.onRail && teammate.onRail && !sc.close && sc.path === teammate.path &&
        sc.next === teammate.next && teammate.s > sc.s && !sc.passing && !sc.queueRecovery && !heldUp &&
        along > 5 && scan.gap < passLook && !sc.pitArmed && !sc.boxing;
      const recovering = this.navigation.solo && !sc.onRail && !sc.direct && !sc.queueRecovery && sc.mode === 'chase';
      const canPass = !recovering && !followTurn && (sc.mode === 'chase' || sc.mode === 'search') &&
        (!sc.cornering || approach && canPassBend(sc, lane, blocker, scan.gap));
      if (followTurn || convoy) {
        const spacing = convoy ? Math.min(16, 2 + v * 0.65) : Math.min(9, 2 + v * 0.42);
        sc.want = Math.min(sc.want, Math.max(1, along + (scan.gap - spacing) * 0.9));
      }
      const bypass = available && (stranded && !sc.rearTime && !sc.escapeT ||
        along < 5 && !teammate.passing && (heldUp || (sc.direct && sc.wing)));
      if (eligible && (lead || this.navigation.solo) && !sc.turnSide && (!blocker || blocker.role === 'traffic') &&
          (!lead || teamPass)) {
        const planner = sc.passPlan ??= new SoloPass();
        target = planner.plan(sc, lane, this.neighbors, ctx, this.walls, this.deps.city);
        if (target) sc.want = sc.desire = Math.min(sc.want, planner.speed);
      } else sc.passPlan?.reset();
      if (sc.queueRecovery && !target && !sc.passing && this.canResume(sc, ctx)) {
        sc.queueRecovery = false;
        sc.rebindT = 0;
      }
      if (!target && canPass && (sc.queueRecovery || (slowed && (blocker?.role !== 'police' || bypass || overtake)) || sc.passing)) {
        target = this.freeLane(sc, ctx, passLook, scan.gap, teamPass);
      }
      if (anticipate && sc.passing && Math.abs(sc.offset) >= c.spec.wid && target * sc.offset <= 0 &&
          !sc.turnSide && alongsideTraffic(sc, this.neighbors) &&
          bendPassClear(sc, lane, sc.offset, GAP_ENTRY_MIN, this.walls, this.deps.city) &&
          clearVehiclePath(c, this.neighbors, this.aim.x, this.aim.z, false)) {
        target = sc.offset;
      }
      if (sc.squeezing) {
        if (target) sc.desire = sc.want = Math.min(sc.want, WALL_PASS_SPEED);
        else sc.want = Math.min(sc.want, SQUEEZE_SPEED);
      } else if (blocker && !ignored) {
        const buffer = teammate?.passing || teammate?.mode === 'reverse' ? Math.min(3, v * 0.25) : 0;
        const aligned = approach && !sc.turnSide && blocker.role === 'traffic' && along > 2 && !sc.cornering &&
          Math.cos(blocker.angle - c.angle) > 0.94 && sc.grip >= 0.95;
        const reserve = aligned ? clamp((v - along) * 0.25, 1.5, GAP_ENTRY_MIN) : GAP_ENTRY_MIN;
        const gap = Math.max(0, scan.gap - buffer - (canPass && slowed && target === 0 ? reserve : 0));
        const cap = along >= 0
          ? Math.sqrt(along * along + 2 * brake * gap)
          : Math.max(0, along + Math.sqrt(2 * brake * gap));
        sc.want = Math.min(sc.want, cap);
        if (!target && sc.direct && teammate?.support && sc.support && yieldsTo(sc, teammate, scan.gap + c.halfLen + teammate.car.halfLen)) {
          sc.desire = sc.want;
        }
      }
    }
    if (sc.queueRecovery && !target && !this.scan.blocker) {
      sc.queueRecovery = false;
      if (!this.navigation.solo) sc.rebindT = 0;
    }
    if (!target) sc.passSince = Infinity;
    else if (!sc.passing) sc.passSince = ctx.time;
    sc.passing = target !== 0;
    const rate = sc.mode === 'chase' && c.type === 'interceptor-c5' ? OVERTAKE_RATE * 1.15 : OVERTAKE_RATE;
    if (sc.onRail) sc.offset += clamp(target - sc.offset, -rate * dt, rate * dt);
    else sc.offset = target;
  }

  private roadAhead(sc: StreetCop): StreetPath {
    const paths = this.navigation.paths;
    return laneAhead(paths[sc.path]!, paths[sc.next]);
  }

  private canResume(sc: StreetCop, ctx: PoliceContext): boolean {
    const c = sc.car, leader = this.scan.blocker;
    if (this.navigation.solo || sc.mode !== 'chase' || sc.turnSide || sc.rearTime || sc.escapeT ||
        sc.pitArmed || sc.boxing || sc.squeezing || ctx.onFoot || ctx.hidden || c.stun > 0 ||
        c.speed < 0 || !Number.isFinite(sc.passAngle) || Math.cos(c.angle - sc.passAngle) < 0.95 ||
        leader?.role !== 'traffic' || Math.cos(c.angle - leader.angle) < 0.9) return false;
    const reach = GAP_ENTRY_MIN + c.speed * c.speed / (2 * c.spec.brake * GAP_BRAKE_SHARE);
    if (this.scan.gap < reach + c.spec.len || leader.speed < c.speed) return false;
    const x = c.pos.x + Math.sin(c.angle) * reach, z = c.pos.y + Math.cos(c.angle) * reach;
    return this.walls.clearPath(c, x, z, c.spec.wid / 2, true, Math.ceil(reach / 2)) &&
      clearVehiclePath(c, this.neighbors, x, z, false);
  }

  /** Legacy gapPlan on the lane frame: lateral offset (left +) of the free slot nearest the current line, 0 when the own line is free. */

  private freeLane(sc: StreetCop, ctx: PoliceContext, look: number, gap: number, teamPass: boolean): number {
    const c = sc.car;
    let dx = Math.sin(c.angle), dz = Math.cos(c.angle), ox = c.pos.x, oz = c.pos.y;
    if (sc.onRail && !sc.direct) {
      const path = this.navigation.paths[sc.path]!, k = sc.seg;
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
    const road = sc.onRail && !sc.direct ? this.roadAhead(sc) : undefined, at = this.at;
    const right = sc.mode === 'chase' ? GAP_LEFT_M : GAP_RIGHT_M;
    const pad = c.spec.wid * 0.5 + GAP_PAD;
    const pass = Math.min(look, Math.max(0, gap) + 2 * c.halfLen + GAP_PASS_EXTRA);
    const lo = this.gapLo, hi = this.gapHi;
    const ax = this.aim.x - c.pos.x, az = this.aim.z - c.pos.y;
    let fits = sc.direct && !sc.passing && !sc.queueRecovery && !ctx.onFoot && !sc.radioAim
      && this.scan.blocker?.role === 'traffic' && Math.abs(sc.passAngle - c.angle) < 0.01
      && ax * dx + az * dz > 0 && Math.abs(ax * lx + az * lz) < 0.25;
    let n = 0, entryGap = gap;
    let obstacle: Vehicle | undefined;
    for (const o of this.neighbors) {
      if (o === c || !o.alive || n === GAP_CARS) continue;
      if (sc.direct && o === ctx.player) continue;
      if (Math.abs(o.roadY - c.roadY) > VERT_GATE) continue;
      const rx = o.pos.x - c.pos.x, rz = o.pos.y - c.pos.y;
      const fwd = rx * dx + rz * dz;
      const along = o.vel.x * dx + o.vel.y * dz;
      const peer = o.role === 'police' && !this.navigation.solo && sc.mode === 'chase' ? this.states.get(o) : undefined;
      const reserved = peer ? reservedShift(sc, peer, fwd, along, lx, lz) : 0;
      if (!reserved && fwd + o.halfLen < -c.halfLen - GAP_REAR_M) continue;
      if (fwd - o.halfLen - c.halfLen > pass + Math.max(0, -along) * GAP_ONCOMING_LOOK) continue;
      const ofx = Math.sin(o.angle), ofz = Math.cos(o.angle);
      // On a lane, sideways means across the road at that car, not across the line of our bonnet.
      if (road) { at.seg = sc.seg; at.sample(road, sc.s + Math.max(0, fwd), 0); }
      const tx = road ? at.fx : dx, tz = road ? at.fz : dz, sx = -tz * DRIVE_SIDE, sz = tx * DRIVE_SIDE;
      const ext = Math.abs(ofx * sx + ofz * sz) * o.halfLen + Math.abs(ofx * tx + ofz * tz) * o.spec.wid * 0.5;
      const lat = road ? (o.pos.x - at.x) * sx + (o.pos.y - at.z) * sz : (o.pos.x - ox) * lx + (o.pos.y - oz) * lz;
      const lateralSpeed = o.vel.x * sx + o.vel.y * sz;
      if (fits) {
        const untilClear = (fwd + o.halfLen + c.halfLen) / Math.max(1, Math.min(c.speed, SQUEEZE_SPEED) - along);
        const closing = Math.max(0, -Math.sign(lat) * lateralSpeed);
        if (Math.abs(lat) < ext + c.spec.wid * 0.5 + closing * Math.max(0.6, untilClear)) fits = false;
      }
      const route = sc.mode === 'chase' && o.role === 'traffic' ? ctx.traffic?.forecast?.(o, ctx.time) : undefined;
      const encounter = Math.min(1.5, Math.max(0.25, fwd / Math.max(1, c.speed - along)));
      const travel = !route ? lateralSpeed * 0.6 : road ? this.sideAt(sc, road, fwd, o, route.dx(encounter), route.dz(encounter), dx, dz) - lat
        : route.dx(encounter) * lx + route.dz(encounter) * lz;
      if (fits && (route || reserved) && Math.abs(lat) - Math.max(0, -Math.sign(lat) * travel, -Math.sign(lat) * reserved) < ext + c.spec.wid * 0.5) fits = false;
      const drift = teamPass && route ? lateralSpeed * Math.min(encounter, 0.6) : 0;
      const a = lat - ext - pad + Math.min(0, travel, drift, reserved);
      const b = lat + ext + pad + Math.max(0, travel, drift, reserved);
      if (b <= -right || a >= GAP_LEFT_M) continue;
      if (a < GAP_OWN_M && b > -GAP_OWN_M) entryGap = Math.min(entryGap, fwd - c.halfLen - o.halfLen);
      obstacle = o;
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
    const flank = sc.direct && sc.wing ? -sc.wing * CONFIG.COP_TRAIL_SPREAD : 0;
    const rejoin = this.navigation.solo && sc.onRail && sc.mode === 'chase';
    const preferred = (sc.passing && !rejoin ? sc.offset : flank) * DRIVE_SIDE;
    const entry = this.passEntry(c, entryGap);
    sc.passEntry = entry;
    let best = Infinity, pick = 0;
    cur = -right;
    for (let k = 0; k <= n && cur < GAP_LEFT_M; k++) {
      const top = k < n ? Math.min(lo[k]!, GAP_LEFT_M) : GAP_LEFT_M;
      if (top - cur > 0.05) {
        const inset = Math.min(rejoin ? 0.2 : GAP_INSET_MAX, (top - cur) * 0.5);
        const corridor = sc.mode === 'chase' && cur > -right && top < GAP_LEFT_M;
        let lat = corridor ? corridorOffset(cur, top, preferred, inset) : clamp(preferred, cur + inset, top - inset);
        let open = road ? this.roadOpen(sc, road, lat, entry) : this.laneOpen(c, ox, oz, dx, dz, lx, lz, lat, entry);
        const tight = !open && sc.direct && !sc.onRail && !c.onViaduct && !corridor &&
          (sc.passing || gap >= GAP_ENTRY_MIN) && c.speed <= SQUEEZE_SPEED;
        if (tight) {
          lat = cur > 0 ? cur : top;
          open = this.laneOpen(c, ox, oz, dx, dz, lx, lz, lat, entry, WALL_PASS_MARGIN);
        }
        const switchCost = preferred * lat < 0 ? 1.5 : 0;
        const score = (tight ? GAP_LEFT_M : 0) + switchCost + Math.abs(lat - preferred) - (corridor && !sc.passing ? 0.7 : 0) + (sc.mode !== 'chase' && lat > pad ? GAP_ONCOMING_BIAS : 0) + (open === 2 ? GAP_CURB_BIAS : 0);
        const reach = tight ? entry : entry * 0.5;
        at.seg = sc.seg;
        if (road) at.sample(road, sc.s + reach, lat * DRIVE_SIDE);
        if (open > 0 && score < best && clearVehiclePath(c, this.neighbors,
          road ? at.x : ox + dx * reach + lx * lat, road ? at.z : oz + dz * reach + lz * lat, sc.direct) &&
          (!(sc.cornering || teamPass) || bendPassClear(sc, this.roadAhead(sc), lat * DRIVE_SIDE, entry,
            this.walls, this.deps.city, teamPass ? pass : 0))) {
          best = score;
          pick = lat;
          sc.squeezing = tight;
        }
      }
      if (k < n) cur = Math.max(cur, hi[k]!);
    }
    if (pick || (!rejoin && !teamPass) || n !== 1 || !obstacle || obstacle.role !== 'traffic' || obstacle.groundSpeed() > 0.5 ||
        c.speed > SQUEEZE_SPEED || c.onViaduct || sc.bend || sc.cornering || sc.queueRecovery || sc.turnSide ||
        ctx.hidden || ctx.onFoot || (!sc.passing && entryGap < GAP_ENTRY_MIN)) return pick * DRIVE_SIDE;

    // Try a tighter line only after both normal gaps failed. Reserve a car length beyond the obstacle.
    const path = this.roadAhead(sc);
    if (path.kind !== 'lane' || path.ring || Math.cos(obstacle.angle - c.angle) < 0.98) return 0;
    const exit = (obstacle.pos.x - ox) * dx + (obstacle.pos.y - oz) * dz + obstacle.halfLen + c.spec.len + c.halfLen;
    for (let side = -1; side <= 1; side += 2) {
      const lat = side < 0 ? lo[0]! + 0.25 : hi[0]! - 0.25;
      if (Math.abs(lat) >= right || sc.offset * lat * DRIVE_SIDE < 0 ||
          !clearVehiclePath(c, this.neighbors, ox + dx * entry + lx * lat, oz + dz * entry + lz * lat, false) ||
          !bendPassClear(sc, path, lat * DRIVE_SIDE, entry, this.walls, this.deps.city, exit)) continue;
      sc.squeezing = true;
      return lat * DRIVE_SIDE;
    }
    return 0;
  }

  private sideAt(sc: StreetCop, road: StreetPath, fwd: number, o: Vehicle, mx: number, mz: number, dx: number, dz: number): number {
    const at = this.at;
    at.seg = sc.seg;
    at.sample(road, sc.s + Math.max(0, fwd + mx * dx + mz * dz), 0);
    return ((o.pos.y + mz - at.z) * at.fx - (o.pos.x + mx - at.x) * at.fz) * DRIVE_SIDE;
  }

  private roadOpen(sc: StreetCop, road: StreetPath, lat: number, entry: number): number {
    const c = sc.car, at = this.at;
    let paved = true;
    at.seg = sc.seg;
    for (let k = 1; k <= 2; k++) {
      at.sample(road, sc.s + entry * k / 2, lat * DRIVE_SIDE);
      if (this.walls.blocked(c, at.x, at.z, c.spec.wid / 2, !c.onViaduct)) return 0;
      if (!this.deps.city.isOnRoad(at.x, at.z, 0)) paved = false;
    }
    return paved ? 1 : 2;
  }

  private passEntry(c: Vehicle, gap: number): number {
    return clamp(gap + 2, GAP_ENTRY_MIN, GAP_ENTRY_BASE + Math.abs(c.speed) * GAP_ENTRY_PER_MPS);
  }

  /** 0 blocked by a solid, 1 on the carriageway, 2 over the sidewalk (cops climb curbs like the player). */

  laneOpen(c: Vehicle, ox: number, oz: number, dx: number, dz: number, lx: number, lz: number, lat: number, entry: number, margin = 0): number {
    const city = this.deps.city;
    const x = ox + lx * lat, z = oz + lz * lat;
    let road = true;
    const samples = margin ? 4 : 2;
    for (let k = 1; k <= samples; k++) {
      const px = x + dx * entry * k / samples, pz = z + dz * entry * k / samples;
      if (this.walls.blocked(c, px, pz, c.spec.wid / 2 + margin, !c.onViaduct)) return 0;
      if (!city.isOnRoad(px, pz, 0)) road = false;
    }
    return road ? 1 : 2;
  }
}
