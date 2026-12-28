import { turnSpeedFor } from '../../../models/drive-math';
import { clamp } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import type { AimPoint } from '../../traffic/car-step-motion';
import { steeringLook } from '../../traffic/street/street-driver';
import { FORECAST_HORIZON } from '../../traffic/street/traffic-forecast';
import type { PoliceContext } from '../model';
import { pressureSpeed, pursuitBrake } from './pursuit-driving';
import { CorridorPoint, PursuitCorridor, type Track } from './pursuit-corridor';
import type { StreetPath } from '../../traffic/street/lane-graph';
import type { StreetCop } from './street-cop';
import type { StreetNavigation } from './street-navigation';
import type { StreetPoliceDeps } from './street-police-deps';
import type { StreetWallSight } from './street-wall-sight';

const SPACING = 1;
const POINTS = 340;
const BEND_SPAN = 4;
const SMOOTH = 16;
const SMOOTH_ROOM = 1.5;
const CORNER_TURN = 0.45;
const JOIN_M = 7;
const CLOSE_IN_M = 16;
const CHECK_S = 0.1;
const MIN_BEND = 0.004;
const FLOOR_SPEED = 6;
const LANE_SIDE = 8;
// The rail speed counts on its own racing line. A weaving car is not on it.
const LANE_PACE = 0.96;
const SQUEEZED_SPEED = 12;
const SIDE_ROOM = 0.4;
const ONCOMING_S = 4;
const REACTION_S = 0.25;
const RISK_PRICE = 6;
const EAGER = 6;
const SPEED_PRICE = 1.5;
const MIN_REACH = 4;
const PAST_M = 8;
const STOP_GAP = 1.5;
/** Left behind a stopped cruiser, so that it can back out of what stopped it. */
const BACKOUT_GAP = 7;
const STOPPED_SPEED = 3;
const YIELD_S = 1;
const YIELD_LIFT = 2;
const PACES = [1.3, 1, 0.7] as const;
const NOBODY: readonly Vehicle[] = [];
const LINES = [0, 1.6, -1.6, 3.2, -3.2, 4.8, -4.8, 6.4, -6.4] as const;

/** The line the player really drove, driven as a road of its own: it has no lanes, no legal side and no signed turns. */
export class StreetWake {
  private readonly rawX = new Float64Array(POINTS * 2);
  private readonly rawZ = new Float64Array(POINTS * 2);
  private readonly bufX = new Float64Array(POINTS * 2);
  private readonly bufZ = new Float64Array(POINTS * 2);
  private readonly bufY = new Float64Array(POINTS * 2);
  private readonly bufCum = new Float64Array(POINTS * 2);
  private readonly bufFx = new Float64Array(POINTS * 2);
  private readonly bufFz = new Float64Array(POINTS * 2);
  private readonly bufAngle = new Float64Array(POINTS * 2);
  private from = 0;
  private to = 0;
  private readonly others: Vehicle[] = [];
  private readonly ahead: { from: number; to: number; gap: number; pace: number; room: number; floor: number }[] = [];
  private readonly mates = new Map<Vehicle, StreetCop>();
  private readonly point = new CorridorPoint();
  private readonly corridor = new PursuitCorridor();
  private readonly spot = { car: undefined! as Vehicle, s: 0, seg: 0, grip: 1 };
  private road: Track = this.view();
  private looked = NaN;

  clear(): void {
    this.from = this.to = 0;
    this.road = this.view();
  }

  private view(): Track {
    const { from, to } = this, last = Math.max(from, to - 1);
    return {
      xs: this.bufX.subarray(from, to), zs: this.bufZ.subarray(from, to), ys: this.bufY.subarray(from, to),
      cum: this.bufCum.subarray(from, to), angle: this.bufAngle.subarray(from, to),
      fx: this.bufFx.subarray(from, last), fz: this.bufFz.subarray(from, last),
      length: to > from ? this.bufCum[to - 1]! : 0,
    };
  }

  record(player: Vehicle): void {
    const { x, y: z } = player.pos;
    if (this.to > this.from) {
      const k = this.to - 1, ds = Math.hypot(x - this.rawX[k]!, z - this.rawZ[k]!);
      if (ds < SPACING) return;
      if (ds > 12 || Math.abs(player.roadY - this.bufY[k]!) > 3) this.clear();
    }
    if (this.to === this.bufX.length) {
      for (const buf of [this.rawX, this.rawZ, this.bufX, this.bufZ, this.bufY, this.bufCum, this.bufFx, this.bufFz, this.bufAngle]) buf.copyWithin(0, this.from, this.to);
      this.to -= this.from;
      this.from = 0;
    }
    this.rawX[this.to] = x;
    this.rawZ[this.to] = z;
    this.bufY[this.to++] = player.roadY;
    if (this.to - this.from > POINTS) this.from++;
    this.smooth(player.angle);
    this.road = this.view();
  }

  /** The way the player went, without every flick of the wheel: a cruiser that copies them brakes for bends the road does not have. */
  private smooth(heading: number): void {
    const { from, to, rawX, rawZ, bufX, bufZ, bufCum, bufFx, bufFz, bufAngle } = this, first = Math.max(from, to - 1 - SMOOTH);
    for (let k = first; k < to; k++) {
      const w = Math.min(SMOOTH, to - 1 - k, k - from);
      let x = 0, z = 0;
      for (let i = k - w; i <= k + w; i++) { x += rawX[i]!; z += rawZ[i]!; }
      const dx = x / (2 * w + 1) - rawX[k]!, dz = z / (2 * w + 1) - rawZ[k]!;
      // A flick ends on the heading it started with. A corner does not, and cutting it meets the kerb.
      const e = Math.min(4, w), a = k - w, b = k + w;
      const ax = rawX[a + e]! - rawX[a]!, az = rawZ[a + e]! - rawZ[a]!, bx = rawX[b]! - rawX[b - e]!, bz = rawZ[b]! - rawZ[b - e]!;
      const turn = e ? Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)) : 0;
      const share = Math.min(1, SMOOTH_ROOM / (Math.hypot(dx, dz) || 1)) * Math.max(0, 1 - turn / CORNER_TURN);
      bufX[k] = rawX[k]! + dx * share;
      bufZ[k] = rawZ[k]! + dz * share;
    }
    for (let k = Math.max(from, first - 1); k < to; k++) {
      const a = Math.max(from, k - 1), b = Math.min(to - 1, k + 1);
      if (k > from) {
        const dx = bufX[k]! - bufX[k - 1]!, dz = bufZ[k]! - bufZ[k - 1]!, ds = Math.max(0.05, Math.hypot(dx, dz));
        bufCum[k] = bufCum[k - 1]! + ds;
        bufFx[k - 1] = dx / ds;
        bufFz[k - 1] = dz / ds;
      } else if (to - from === 1) bufCum[k] = 0;
      const yaw = a < b ? Math.atan2(bufX[b]! - bufX[a]!, bufZ[b]! - bufZ[a]!) : heading, was = k > from ? bufAngle[k - 1]! : yaw;
      bufAngle[k] = was + Math.atan2(Math.sin(yaw - was), Math.cos(yaw - was));
    }
  }

  /** Puts the cruiser on the player's line; false when it is not on it or already close enough to fight. */
  join(sc: StreetCop, ctx: PoliceContext): boolean {
    const c = sc.car, { road } = this, was = sc.wakeS;
    sc.wakeS = NaN;
    sc.weaving = false;
    if (sc.mode !== 'chase' || ctx.onFoot || ctx.hidden || c.stun > 0 || c.speed < 0 || c.onViaduct ||
        sc.turnSide || sc.queueRecovery || sc.escapeT > 0 || sc.rearYield || sc.boxing || sc.pitArmed) return false;
    const hx = Math.sin(c.angle), hz = Math.cos(c.angle);
    let best = NaN, score = Infinity;
    for (let k = road.fx.length - 1; k >= 0; k--) {
      const dx = c.pos.x - road.xs[k]!, dz = c.pos.y - road.zs[k]!, fx = road.fx[k]!, fz = road.fz[k]!;
      const along = dx * fx + dz * fz, side = Math.abs(dz * fx - dx * fz);
      if (along < -0.5 || along > road.cum[k + 1]! - road.cum[k]! + 0.5 || side > JOIN_M ||
          hx * fx + hz * fz < 0.5 || Math.abs(c.roadY - road.ys[k]!) > 2.5) continue;
      const s = road.cum[k]! + along;
      // Keep the stretch it is already on; a newcomer takes the one nearest to the player.
      const miss = Number.isNaN(was) ? road.length - s : Math.abs(s - was);
      if (miss >= score) continue;
      score = miss;
      best = s;
      this.spot.seg = k;
    }
    if (Number.isNaN(best) || road.length - best < CLOSE_IN_M) return false;
    sc.wakeS = best;
    return true;
  }

  drive(sc: StreetCop, ctx: PoliceContext, nav: StreetNavigation, neighbors: readonly Vehicle[], walls: StreetWallSight,
        city: Pick<StreetPoliceDeps['city'], 'isOnRoad'>, aim: AimPoint): boolean {
    const c = sc.car, { spot, point } = this, wakeS = sc.wakeS, cap = nav.chaseCap(sc);
    const reach = clamp(c.speed * 1.5 + 8, 14, 64);
    const lane = this.laneBeside(sc, nav, wakeS, reach);
    const road = lane ?? this.road, s = lane ? sc.s : wakeS;
    if (sc.wakeLane !== !!lane) sc.wakeLine = NaN;
    sc.wakeLane = !!lane;
    let k = 0;
    while (k < road.fx.length - 1 && road.cum[k + 1]! < s) k++;
    spot.car = c;
    spot.s = s;
    spot.seg = k;
    spot.grip = sc.grip;
    point.seg = k;
    point.sample(road, s, 0);
    const start = (c.pos.y - point.z) * point.fx - (c.pos.x - point.x) * point.fz;
    const late = ctx.time - sc.wakeCheck;
    // One cruiser looks per frame, so five of them never add up to a slow one.
    if (late < -CHECK_S || Number.isNaN(sc.wakeLine) || late > CHECK_S / 2 || late >= 0 && this.looked !== ctx.time) {
      this.looked = ctx.time;
      sc.wakeCheck = ctx.time + CHECK_S;
      const line = this.freeLine(sc, road, start, Math.min(reach, road.length - s - c.halfLen - 1), neighbors, ctx, walls, city, nav.list);
      sc.wakeClear = line !== undefined;
      if (line !== undefined) sc.wakeLine = line;
    }
    if (!sc.wakeClear) {
      if (sc.onRail || sc.trackingRoad) {
        // The lane knows how to queue, pass and wait. This line only knows how to be free.
        sc.onRail = true;
        sc.trackingRoad = false;
        return false;
      }
      // Against a rail no line fits. The player's own line leads off it.
      sc.wakeLine = 0;
      sc.wakeSpeed = SQUEEZED_SPEED;
    }
    const look = steeringLook(c);
    point.seg = k;
    point.sample(road, Math.min(road.length, s + look), sc.wakeLine);
    aim.x = point.x;
    aim.z = point.z;
    sc.desire = this.bendLimit(sc, wakeS, lane ? lane.length - s : 0, lane ? Math.min(cap, nav.railSpeed(sc) * LANE_PACE) : cap);
    if (this.road.length - wakeS < 45) {
      sc.desire = Math.min(sc.desire, Math.max(FLOOR_SPEED, pressureSpeed(c, ctx.player, c.pos.distanceTo(ctx.player.pos), sc.grip, cap)));
    }
    sc.want = Math.min(sc.desire, sc.wakeSpeed);
    sc.weaving = sc.wakeClear;
    return true;
  }

  /** The lane running beside the player's line: smoother than the line itself, and on the right side of the road. */
  private laneBeside(sc: StreetCop, nav: StreetNavigation, s: number, reach: number): StreetPath | undefined {
    const lane = sc.onRail || sc.trackingRoad ? nav.paths[sc.path]! : undefined, { point, road } = this;
    if (lane?.kind !== 'lane' || lane.length - sc.s < reach + sc.car.halfLen + 1) return undefined;
    for (const d of [reach / 2, reach]) {
      const at = Math.min(road.length, s + d);
      point.seg = 0;
      point.sample(road, at, 0);
      const { x, z, fx, fz } = point;
      point.seg = sc.seg;
      point.sample(lane, sc.s + at - s, 0);
      const dx = x - point.x, dz = z - point.z;
      if (fx * point.fx + fz * point.fz < 0.8 || Math.abs(dz * point.fx - dx * point.fz) > LANE_SIDE) return undefined;
    }
    return lane;
  }

  private freeLine(sc: StreetCop, road: Track, start: number, reach: number, neighbors: readonly Vehicle[], ctx: PoliceContext, walls: StreetWallSight,
                   city: Pick<StreetPoliceDeps['city'], 'isOnRoad'>, list: readonly StreetCop[]): number | undefined {
    const c = sc.car, { corridor, spot, others, mates } = this;
    const hx = Math.sin(c.angle), hz = Math.cos(c.angle);
    let left = -Infinity, right = Infinity;
    others.length = this.ahead.length = 0;
    mates.clear();
    for (const mate of list) mates.set(mate.car, mate);
    for (const v of neighbors) {
      const dx = v.pos.x - c.pos.x, dz = v.pos.y - c.pos.y;
      const along = dx * hx + dz * hz, side = dz * hx - dx * hz, width = (c.spec.wid + v.spec.wid) / 2;
      const gap = Math.abs(along) - c.halfLen - v.halfLen, room = Math.abs(side) - width;
      if (v === c) continue;
      // A car already alongside only closes its own side.
      const mate = mates.get(v), leads = along > 0 || along === 0 && v.id < c.id;
      const beside = gap < 0 && room > -0.3 && room < SIDE_ROOM + 0.1;
      if (beside || mate && !leads && gap < STOP_GAP + YIELD_S * Math.max(0, v.speed - c.speed) && room > 0) {
        const free = Math.max(0.2, room - SIDE_ROOM);
        if (side > 0) right = Math.min(right, start + free);
        else left = Math.max(left, start - free);
        if (!mate || !leads) continue;
      }
      // The cruiser in front holds its line and the one behind goes round it.
      if (v.role === 'police' && along <= 0 && (gap >= 0 || room < 0)) continue;
      if (Math.hypot(dx, dz) > reach + 2 * FORECAST_HORIZON * v.vel.length() + 12) continue;
      others.push(v);
      if (!leads) continue;
      const at = this.sideOf(road, along, v.pos.x, v.pos.y), pace = v.vel.x * this.point.fx + v.vel.y * this.point.fz;
      // A cruiser ahead owns the line it is moving to, not only the one it is on.
      let next = at;
      if (mate?.mode === 'chase' && v.speed > STOPPED_SPEED) {
        const ax = mate.aimX - v.pos.x, az = mate.aimZ - v.pos.y, travel = v.speed * YIELD_S, u = Math.min(1, travel / (Math.hypot(ax, az) || 1));
        next = this.sideOf(road, along + travel * u, v.pos.x + ax * u, v.pos.y + az * u);
      }
      this.ahead.push({
        from: Math.min(at, next) - width - SIDE_ROOM, to: Math.max(at, next) + width + SIDE_ROOM, gap, pace,
        room: mate && v.speed < STOPPED_SPEED ? BACKOUT_GAP : STOP_GAP,
        // Falling in behind a cruiser that moves takes a lift, not an emergency stop.
        floor: mate && v.speed >= STOPPED_SPEED ? pace - YIELD_LIFT : 0,
      });
    }
    corridor.ignore = ctx.player;
    const held = sc.wakeClear ? sc.wakeLine : 0;
    let best: number | undefined, cost = Infinity;
    // The bend already takes part of the grip; only the rest can move the car sideways.
    this.point.seg = spot.seg;
    this.point.sample(road, spot.s, 0);
    const from = this.point.angle, half = Math.max(6, reach / 2);
    this.point.sample(road, spot.s + half, 0);
    const grip = c.spec.maxLateralG * sc.grip * 9.81, bend = Math.abs(this.point.angle - from) / half;
    const g = Math.max(grip * 0.3, grip - c.speed * c.speed * bend), brake = 2 * pursuitBrake(c, sc.grip);
    corridor.margin = SIDE_ROOM;
    corridor.wallRoom = Math.min(0.5, c.speed * 0.02);
    const eager = c.speed + EAGER;
    for (let i = -1; i < LINES.length; i++) {
      const line = i < 0 ? start : LINES[i]!;
      if (line < left || line > right) continue;
      let risk = 0, follow = Infinity;
      for (const { from, to, gap, pace, room, floor } of this.ahead) {
        if (line <= from || line >= to) continue;
        // The sweep sees a second and a half; the other side of the road needs longer to leave again.
        if (pace < -3) risk = Math.max(risk, (ONCOMING_S - gap / (Math.max(5, c.speed) - pace)) * RISK_PRICE);
        // Two cars at one speed never meet in the sweep. Room to react is what keeps the nose off the bumper when the first one brakes.
        else follow = Math.min(follow, Math.max(floor, Math.sqrt(Math.max(0, pace * Math.abs(pace) + brake * (gap - room - c.speed * REACTION_S)))));
      }
      const shift = Math.abs(line - start), swerve = Math.sqrt(6 * shift / g);
      for (const pace of PACES) {
        const price = shift + 0.6 * Math.abs(line) + (line === held ? -1 : 0) + (1.3 - pace) * 6 + risk;
        if (price >= cost) break;
        const entry = Math.max(5, shift * 1.6, c.speed * pace * swerve);
        if (entry > reach * 1.3) continue;
        // Cars first: walls cost far more to look at, and only a line that can still win needs them.
        const open = corridor.clear(spot, road, start, line, entry, reach, others, ctx, undefined, city);
        const behind = Number.isNaN(corridor.pace) ? 0 : Math.max(0, corridor.pace);
        if (!open && Number.isNaN(corridor.pace) && corridor.reached < MIN_REACH) continue;
        // Nothing open all the way: the line that costs least speed, as fast as what blocks it or able to stop before it.
        let speed = Math.min(follow, open ? Infinity : Math.sqrt(behind * behind + brake * Math.max(0, corridor.reached - 2)));
        if (price + Math.max(0, eager - speed) * SPEED_PRICE >= cost) continue;
        // A wall right after the car in front still closes the line.
        if (!corridor.clear(spot, road, start, line, entry, open ? reach : Math.min(reach, corridor.reached + PAST_M), NOBODY, ctx, walls, city)) {
          if (corridor.reached < MIN_REACH) continue;
          speed = Math.min(speed, Math.sqrt(brake * (corridor.reached - 2)));
        }
        const total = price + Math.max(0, eager - speed) * SPEED_PRICE;
        if (total >= cost) continue;
        cost = total;
        best = line;
        sc.wakeSpeed = Math.min(shift > 0.6 ? entry / swerve : Infinity, speed);
      }
    }
    return best;
  }

  /** Side of the road line a point falls on, `ahead` metres from the cruiser. */
  private sideOf(road: Track, ahead: number, x: number, z: number): number {
    const { point, spot } = this;
    point.seg = spot.seg;
    point.sample(road, Math.min(road.length, spot.s + ahead), 0);
    return (z - point.z) * point.fx - (x - point.x) * point.fz;
  }

  /** Speed for the bends of the player's line, from `skip` metres ahead. */
  private bendLimit(sc: StreetCop, s: number, skip: number, limit: number): number {
    const c = sc.car, { road } = this;
    const brake = 2 * pursuitBrake(c, sc.grip), g = c.spec.maxLateralG * sc.grip, reaction = 0.14 * Math.max(0, c.speed);
    for (let k = BEND_SPAN; k < road.fx.length - BEND_SPAN; k++) {
      if (road.cum[k + 1]! < s + skip) continue;
      const d = Math.max(0, road.cum[k]! - s - reaction);
      if (d * brake >= limit * limit) break;
      const bend = Math.abs(road.angle[k + BEND_SPAN]! - road.angle[k - BEND_SPAN]!) / (road.cum[k + BEND_SPAN]! - road.cum[k - BEND_SPAN]!);
      if (bend < MIN_BEND) continue;
      limit = Math.min(limit, Math.sqrt(Math.max(FLOOR_SPEED, turnSpeedFor(1 / bend, g)) ** 2 + brake * d));
    }
    return limit;
  }
}
