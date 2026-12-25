import { SoloContraflow } from './solo-contraflow';
import { SoloRecovery } from './solo-recovery';
import { DIRECT_EXIT } from './street-driving-limits';
import type { StreetCop } from './street-cop';
import type { StreetNavigation } from './street-navigation';
import type { PoliceContext } from '../model';
import type { StreetWallSight } from './street-wall-sight';
import type { StreetPoliceDeps } from './street-police-deps';
import type { Vehicle } from '../../../models/vehicle';
import type { StreetPath } from '../../traffic/street/lane-graph';

interface Sample { x: number; z: number; y: number; fx: number; fz: number; distance: number }

const SPACING = 2;

export class SoloTrail {
  readonly contraflow = new SoloContraflow();
  readonly recovery = new SoloRecovery();
  private readonly points: Sample[] = [];
  private approach?: StreetPath;
  private choice = -1;
  private cursor = 0;
  private count = 0;
  private distance = 0;

  private readonly capacity: number;

  constructor(private readonly reach = DIRECT_EXIT) {
    this.capacity = Math.ceil(reach / SPACING) + 16;
  }

  clear(): void {
    this.recovery.reset();
    this.approach = undefined;
    this.choice = -1;
    this.cursor = this.count = this.distance = 0;
  }

  private back(i: number): Sample {
    return this.points[(this.cursor + this.capacity - 1 - i) % this.capacity]!;
  }

  behind(distance: number): Readonly<Sample> | undefined {
    for (let i = 0; i < this.count; i++) {
      const point = this.back(i);
      if (this.distance - point.distance >= distance) return point;
    }
    return undefined;
  }

  record(player: Vehicle): boolean {
    const { x, y: z } = player.pos;
    const speed = player.vel.length();
    if (this.count) {
      const last = this.back(0);
      const ds = Math.hypot(x - last.x, z - last.z);
      if (ds > 12 || Math.abs(player.roadY - last.y) > 3) this.clear();
      else if (ds < SPACING) return false;
      else this.distance += ds;
    }
    const point = this.points[this.cursor] ??= { x, z, y: 0, fx: 0, fz: 0, distance: 0 };
    point.x = x;
    point.z = z;
    point.y = player.roadY;
    point.fx = speed > 2 ? player.vel.x / speed : Math.sin(player.angle);
    point.fz = speed > 2 ? player.vel.y / speed : Math.cos(player.angle);
    point.distance = this.distance;
    this.cursor = (this.cursor + 1) % this.capacity;
    this.count = Math.min(this.capacity, this.count + 1);
    return true;
  }

  exit(lane: StreetPath): number {
    return this.approach === lane ? this.choice : -1;
  }

  look(sc: StreetCop, base: number): number {
    if (!sc.cornering || sc.bendDistance >= base || !ready(sc)) return base;
    // Limit the chord's inward cut to about half the car width.
    return Math.min(base, Math.max(4, Math.sqrt(4 * sc.car.spec.wid / Math.abs(sc.bend))));
  }

  lineOffset(path: StreetPath, k: number, x: number, z: number, apex: number): number {
    if (path.id !== this.choice || !this.approach || !apex) return apex;
    const fx = path.fx[k]!, fz = path.fz[k]!;
    for (let i = 0; i < this.count; i++) {
      const p = this.back(i);
      const dx = p.x - x, dz = p.z - z;
      if (dx * dx + dz * dz > 25 || Math.abs(dx * fx + dz * fz) > SPACING ||
          Math.abs(p.y - path.ys[k]!) > 2 || p.fx * fx + p.fz * fz < 0.92) continue;
      const side = dz * fx - dx * fz;
      const limit = Math.min(0.12, Math.abs(apex));
      return apex + Math.max(-limit, Math.min(limit, side * 0.08));
    }
    return apex;
  }

  private crossing(lane: StreetPath): Sample | undefined {
    const k = lane.fx.length - 1;
    const x = lane.xs[k + 1]!, z = lane.zs[k + 1]!;
    for (let i = 0; i < this.count; i++) {
      const point = this.back(i);
      const dx = point.x - x, dz = point.z - z;
      const along = dx * lane.fx[k]! + dz * lane.fz[k]!;
      if (along < -8 || along > (i === this.count - 1 ? 20 : 8) || Math.abs(dx * lane.fz[k]! - dz * lane.fx[k]!) > 7 ||
          Math.abs(point.y - lane.ys[k + 1]!) > 3 || point.fx * lane.fx[k]! + point.fz * lane.fz[k]! < 0.65) continue;
      const entered = point.distance - along;
      if (this.distance - entered > this.reach) return;
      while (i > 0 && this.back(i - 1).distance - entered <= 28) i--;
      return this.back(i).distance - entered >= 7 ? this.back(i) : undefined;
    }
    return;
  }

  choose(lane: StreetPath, paths: readonly StreetPath[], car: Vehicle): number {
    const point = this.crossing(lane);
    if (!point) return -1;
    const radius = car.wheelbase / Math.tan(car.spec.steerMax);
    let best = -1, score = 49;
    for (const id of lane.succ) {
      const turn = paths[id]!;
      if (turn.kind !== 'connector' || turn.ring || (turn.turnRadius && turn.turnRadius < radius)) continue;
      for (let k = 0; k < turn.fx.length; k++) {
        const fx = turn.fx[k]!, fz = turn.fz[k]!;
        const dot = point.fx * fx + point.fz * fz;
        if (dot < 0.8) continue;
        const dx = point.x - turn.xs[k]!, dz = point.z - turn.zs[k]!;
        const span = turn.cum[k + 1]! - turn.cum[k]!;
        const at = Math.max(0, Math.min(span, dx * fx + dz * fz));
        if (Math.abs(point.y - turn.ys[k]! - (turn.ys[k + 1]! - turn.ys[k]!) * at / (span || 1)) > 2) continue;
        // Compare headings as the separation of two 16 m rays.
        const error = (dx - at * fx) ** 2 + (dz - at * fz) ** 2 + 2 * 16 ** 2 * (1 - dot);
        if (error < score) { score = error; best = id; }
      }
    }
    return best;
  }

  limitLead(lane: StreetPath | undefined, player: Vehicle, lead: number): number {
    if (!lane || lane.succ.length < 2 || lane.kind !== 'lane') return lead;
    const k = lane.fx.length - 1;
    const fx = lane.fx[k]!, fz = lane.fz[k]!;
    const speed = player.vel.x * fx + player.vel.y * fz;
    if (speed <= 0) return lead;
    const left = (lane.xs[k + 1]! - player.pos.x) * fx + (lane.zs[k + 1]! - player.pos.y) * fz;
    return Math.max(0, Math.min(lead, left / speed));
  }

  cancelTurn(sc: StreetCop, ctx: PoliceContext, walls: StreetWallSight, city: Pick<StreetPoliceDeps['city'], 'isOnRoad'>): boolean {
    const c = sc.car, p = ctx.player;
    if (!sc.turnSide || sc.threePoint.active || sc.seenAge || sc.mode !== 'chase' || ctx.hidden || ctx.onFoot ||
        c.speed < 0 || c.stun > 0 || sc.queueRecovery || sc.escapeT || c.onViaduct || p.speed < 2 ||
        Math.abs(c.roadY - p.roadY) > 2 || c.pos.distanceToSquared(p.pos) > 32 ** 2) return false;
    const fx = Math.sin(c.angle), fz = Math.cos(c.angle);
    const ahead = (p.pos.x - c.pos.x) * fx + (p.pos.y - c.pos.y) * fz;
    if (ahead < 0 && (sc.turnHeading - c.angle) * sc.turnSide < Math.PI - 0.4) return false;
    return fx * p.vel.x + fz * p.vel.y > p.speed * 0.94 &&
      walls.roadClear(c, p.pos.x, p.pos.y, city, Math.ceil(c.pos.distanceTo(p.pos) / 1.5) || 1);
  }

  alongside(sc: StreetCop, ctx: PoliceContext, distance: number, walls: StreetWallSight,
    city: Pick<StreetPoliceDeps['city'], 'isOnRoad'>, target = -1): boolean {
    const c = sc.car, p = ctx.player;
    if (sc.seenAge !== 0 || !ready(sc) || ctx.hidden || ctx.onFoot || distance > 32 || p.speed < 2 ||
        Math.abs(c.roadY - p.roadY) > 2) return false;
    const fx = Math.sin(c.angle), fz = Math.cos(c.angle);
    const side = (p.pos.x - c.pos.x) * fz - (p.pos.y - c.pos.y) * fx;
    const forward = fx * p.vel.x + fz * p.vel.y;
    const sameRoad = sc.path === target && forward > p.speed * 0.9;
    return (sameRoad || Math.abs(side) <= 7 && forward > p.speed * 0.75) &&
      walls.roadClear(c, p.pos.x, p.pos.y, city, Math.ceil(distance / 1.5) || 1);
  }

  update(sc: StreetCop, nav: StreetNavigation, ctx: PoliceContext, walls: StreetWallSight,
    city: Pick<StreetPoliceDeps['city'], 'isOnRoad'>, gap = sc.car.pos.distanceTo(ctx.player.pos)): void {
    const path = nav.paths[sc.path];
    const previous = path ? this.exit(path) : -1;
    this.track(sc, nav, ctx, walls, city, gap);
    if (previous >= 0 && path && this.exit(path) < 0 && sc.next === previous && nav.field.valid && ready(sc)) {
      nav.chooseNext(sc);
    }
  }

  private track(sc: StreetCop, nav: StreetNavigation, ctx: PoliceContext, walls: StreetWallSight,
    city: Pick<StreetPoliceDeps['city'], 'isOnRoad'>, gap: number): void {
    if (sc.seenAge !== 0 || ctx.heat <= 0 || ctx.hidden || ctx.onFoot || ctx.player.speed < -1) {
      this.clear();
      return;
    }
    const changed = this.record(ctx.player);
    this.recovery.check(sc, nav, ctx.time, gap);
    const path = nav.paths[sc.path];
    if (!path || !ready(sc) || gap > DIRECT_EXIT) {
      this.approach = undefined;
      return;
    }
    if (path.kind === 'lane') {
      if (path.succ.length < 2 || path.length - sc.s > 65) {
        this.approach = undefined;
        return;
      }
      if (changed || path !== this.approach) this.choice = this.choose(path, nav.paths, sc.car);
      this.approach = path;
      if (this.choice >= 0 && sc.next !== this.choice) nav.chooseNext(sc);
      return;
    }
    const lane = this.approach;
    if (!lane || !lane.succ.includes(path.id) || sc.s > 16) {
      this.approach = undefined;
      return;
    }
    if (!changed) return;
    const id = this.choose(lane, nav.paths, sc.car);
    if (id < 0 || id === sc.path) return;
    const turn = nav.paths[id]!;
    if (turn.junction !== path.junction || sc.s >= turn.length) return;
    let k = 0;
    while (k + 1 < turn.fx.length && turn.cum[k + 1]! < sc.s) k++;
    const ds = sc.s - turn.cum[k]!;
    const x = turn.xs[k]! + turn.fx[k]! * ds, z = turn.zs[k]! + turn.fz[k]! * ds;
    const c = sc.car;
    if (Math.hypot(x - c.pos.x, z - c.pos.y) > 4 || Math.abs(turn.ys[k]! - c.roadY) > 2 ||
        turn.fx[k]! * Math.sin(c.angle) + turn.fz[k]! * Math.cos(c.angle) < 0.94 ||
        !walls.roadClear(c, x, z, city, 4)) return;
    this.choice = id;
    nav.bind(sc, id, sc.s, k);
    sc.trackingRoad = false;
  }
}

function ready(sc: StreetCop): boolean {
  return (sc.onRail || sc.trackingRoad) && sc.mode === 'chase' && !sc.turnSide && !sc.passing &&
    !sc.squeezing && !sc.queueRecovery && !sc.escapeT && sc.car.stun <= 0 && !sc.car.onViaduct;
}
