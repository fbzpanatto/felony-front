import { CONFIG } from '../../../models/constants';
import { DRIVE_SIDE } from '../../../models/road-profile';
import { clamp } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import type { AimPoint } from '../../traffic/car-step-motion';
import { scanVehicleGaps, VERT_GATE } from '../../traffic/scan-passes';
import type { ConsolidatedScan } from '../../traffic/sensors';
import { clearVehiclePath } from '../clear-vehicle-path';
import type { PoliceContext } from '../model';
import { corridorOffset } from './pursuit-driving';
import type { StreetWallSight } from './street-wall-sight';
import type { StreetCop } from './street-cop';
import type { StreetPoliceDeps } from './street-police-deps';
import type { StreetNavigation } from './street-navigation';
import { GAP_LOOK_MIN, GAP_ENTRY_MIN } from './street-driving-limits';

const OVERTAKE_RATE = 4;
const OVERTAKE_SLOWER = 2;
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
const GAP_BRAKE_SHARE = 0.6;
const SCAN_REACH_MIN = 8;
const SCAN_REACH_BASE = 6;
const SCAN_REACH_PER_MPS = 1.6;
const SCAN_PAD = 20;
const SCAN_MAX = 80;

export class StreetPassing {
  readonly neighbors: Vehicle[] = [];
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

  limitByLeader(sc: StreetCop, dt: number, ctx: PoliceContext): void {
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
      if (sc.trace && blocker && !ignored) sc.trace.leader = { id: blocker.id, role: blocker.role, gap: scan.gap };
      const along = blocker ? blocker.vel.x * Math.sin(c.angle) + blocker.vel.y * Math.cos(c.angle) : 0;
      const passLook = sc.mode === 'chase'
        ? Math.min(scan.reach, look + PASS_ALIGNMENT_S * Math.max(0, v - along))
        : look;
      const slowed = blocker !== null && !ignored && scan.gap < passLook && along < sc.want - OVERTAKE_SLOWER;
      const teammate = sc.mode === 'chase' && blocker?.role === 'police' ? this.states.get(blocker) : undefined;
      const heldUp = teammate && (teammate.jamT > 0.3 || (!sc.support && teammate.want < 2 && sc.want > 8 && scan.gap > 4));
      const followTurn = teammate && !heldUp && !sc.queueRecovery && !sc.passing && !sc.pitArmed && !sc.boxing &&
        along > 1 && scan.gap < passLook && Math.cos(c.angle - teammate.car.angle) > 0.55 &&
        (sc.cornering || teammate.cornering || Math.abs(teammate.car.steer) > 0.18 ||
          (sc.onRail && sc.bendDistance < Math.max(10, v * 1.2)));
      const convoy = teammate && sc.onRail && teammate.onRail && !sc.close && sc.path === teammate.path &&
        sc.next === teammate.next && teammate.s > sc.s && !sc.passing && !sc.queueRecovery && !heldUp &&
        along > 5 && scan.gap < passLook && !sc.pitArmed && !sc.boxing;
      const queuedTurn = slowed && sc.support > 0 && c.onPlaceRoad && !sc.queueRecovery && !sc.passing && along > 2 &&
        (sc.onRail || sc.trackingRoad) && this.navigation.paths[sc.path]!.length - sc.s <
          Math.min(65, v * (1 + (scan.gap + 4 * c.halfLen) / Math.max(1, v - along)));
      const canPass = !queuedTurn && !followTurn && !sc.cornering && (sc.mode === 'chase' || sc.mode === 'search');
      if (followTurn || convoy) {
        const spacing = convoy ? Math.min(16, 2 + v * 0.65) : Math.min(9, 2 + v * 0.42);
        sc.want = Math.min(sc.want, Math.max(1, along + (scan.gap - spacing) * 0.9));
      }
      const bypass = teammate && along < 5 && (heldUp || (sc.direct && sc.wing)) &&
        !teammate.passing && !teammate.turnSide && teammate.mode !== 'reverse' && !teammate.boxing;
      if (canPass && (sc.queueRecovery || (slowed && (blocker?.role !== 'police' || bypass)) || sc.passing)) {
        target = this.freeLane(sc, ctx, passLook, scan.gap);
      }
      if (sc.squeezing) {
        if (target) sc.desire = sc.want = Math.min(sc.want, WALL_PASS_SPEED);
        else sc.want = Math.min(sc.want, SQUEEZE_SPEED);
      } else if (blocker && !ignored) {
        const buffer = teammate?.passing || teammate?.mode === 'reverse' ? Math.min(3, v * 0.25) : 0;
        const gap = Math.max(0, scan.gap - buffer - (canPass && slowed && target === 0 ? GAP_ENTRY_MIN : 0));
        const cap = along >= 0
          ? Math.sqrt(along * along + 2 * brake * gap)
          : Math.max(0, along + Math.sqrt(2 * brake * gap));
        sc.want = Math.min(sc.want, cap);
        if (!target && sc.direct && teammate?.support && teammate.support < sc.support && !teammate.jamT) {
          sc.desire = sc.want;
        }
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
      if (fits && route && Math.abs(lat) - Math.max(0, -Math.sign(lat) * travel) < ext + c.spec.wid * 0.5) fits = false;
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
    const flank = sc.direct && sc.wing ? -sc.wing * CONFIG.COP_TRAIL_SPREAD : 0;
    const preferred = (sc.passing ? sc.offset : flank) * DRIVE_SIDE;
    const entry = this.passEntry(c, entryGap);
    sc.passEntry = entry;
    let best = Infinity, pick = 0;
    cur = -right;
    for (let k = 0; k <= n && cur < GAP_LEFT_M; k++) {
      const top = k < n ? Math.min(lo[k]!, GAP_LEFT_M) : GAP_LEFT_M;
      if (top - cur > 0.05) {
        const inset = Math.min(GAP_INSET_MAX, (top - cur) * 0.5);
        const corridor = sc.mode === 'chase' && cur > -right && top < GAP_LEFT_M;
        let lat = corridor ? corridorOffset(cur, top, preferred, inset) : clamp(preferred, cur + inset, top - inset);
        let open = this.laneOpen(c, ox, oz, dx, dz, lx, lz, lat, entry);
        const tight = !open && sc.direct && !sc.onRail && !c.onViaduct && !corridor &&
          (sc.passing || gap >= GAP_ENTRY_MIN) && c.speed <= SQUEEZE_SPEED;
        if (tight) {
          lat = cur > 0 ? cur : top;
          open = this.laneOpen(c, ox, oz, dx, dz, lx, lz, lat, entry, WALL_PASS_MARGIN);
        }
        const switchCost = preferred * lat < 0 ? 1.5 : 0;
        const score = (tight ? GAP_LEFT_M : 0) + switchCost + Math.abs(lat - preferred) - (corridor && !sc.passing ? 0.7 : 0) + (sc.mode !== 'chase' && lat > pad ? GAP_ONCOMING_BIAS : 0) + (open === 2 ? GAP_CURB_BIAS : 0);
        const reach = tight ? entry : entry * 0.5;
        if (open > 0 && score < best && clearVehiclePath(c, this.neighbors,
          ox + dx * reach + lx * lat, oz + dz * reach + lz * lat, sc.direct)) {
          best = score;
          pick = lat;
          sc.squeezing = tight;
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
