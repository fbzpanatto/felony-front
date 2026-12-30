import { CONFIG } from '../../../models/constants';
import type { VehicleType } from '../../../models/types';
import { clamp, lerp } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import { signalApproachBrake, STREET_STOP_MARGIN, type StreetSignalsApi } from '../../city/street-signals';
import { SEMI_TRAIN_LEN } from '../../vehicles/stylized/semi/rig';
import { minimumRadius } from '../../places/campos-town/town-clearance';
import { CAMPOS_TRAFFIC } from '../../places/campos-town/town-lanes';
import { placePath, type StreetPath } from './lane-graph';

import { firstTrafficStation, populationSpacing, trafficAppearance } from './traffic-identity';

interface Identity { source: string; availabilityRoll: number; type: VehicleType; livery?: number }
// Route odds per road rank; independent of populationSpacing (id density).
const ROUTE_SPACING = [180, 100, 50, 30] as const;
const GROUPS = 4;
const TICK = 0.05;
const MAX_GHOSTS = 50;
export const STREET_TIER_COOLDOWN = 5;
export const LANE_PACE_RIGHT = 0.72;
export const LANE_PACE_LEFT = 0.97;

export const laneBand = (path: StreetPath): number => {
  const slot = path.laneSlot;
  if (!slot) return 1;
  const leftness = slot.count > 1 ? 1 - slot.fromLeft / (slot.count - 1) : 0.5;
  return lerp(LANE_PACE_RIGHT, LANE_PACE_LEFT, leftness);
};

export const laneCruise = (path: StreetPath, pace: number, maxSpeed: number): number =>
  Math.min(path.speedLimit * laneBand(path) * pace, maxSpeed * 0.9);

export const heavyBarred = (path: StreetPath, type: VehicleType): boolean =>
  !!path.laneSlot && CONFIG.VEHICLES[type].cls === 'heavy' && path.laneSlot.fromLeft < Math.floor(path.laneSlot.count / 2);

interface Source { readonly path: StreetPath; readonly from: number; readonly to: number }

type OnScreen = (x: number, z: number, y: number) => boolean;

export interface PopulationCar {
  id: number;
  identity?: Identity;
  type: VehicleType;
  car: Vehicle | null;
  path: number;
  s: number;
  seg: number;
  next: number;
  ringExit: number;
  speed: number;
  x: number;
  y: number;
  z: number;
  angle: number;
  switchedAt: number;
}

export class StreetPopulation {
  readonly cars: PopulationCar[] = [];
  time = 0;

  private sources: Source[] = [];
  private readonly groups: PopulationCar[][] = Array.from({ length: GROUPS }, () => []);
  private ringExits = new Map<number, number[]>();
  private weights: Float64Array;
  private covered: Uint8Array | null = null;
  private pickType: (() => VehicleType) | null = null;
  private mass = 0;
  private seeded = false;
  private readonly identities = new Set<string>();
  private id = 0;
  private remainder = 0;
  private group = 0;
  private readonly focus = { x: 0, z: 0, edgeX: 0, edgeZ: 0 };
  private onScreen?: OnScreen;
  private nextRefresh = 0;

  constructor(private readonly paths: readonly StreetPath[],
    private readonly roster?: { seed: string; laneKey(path: number): string | undefined }) {
    this.weights = new Float64Array(0);
    this.rebuild(null);
  }

  private rebuild(covered: Uint8Array | null): Source[] {
    const { paths } = this;
    const before = this.covered;
    this.covered = covered;
    this.weights = new Float64Array(paths.length).fill(-1);
    this.ringExits = new Map();
    this.sources = [];
    this.mass = 0;
    const fresh: Source[] = [];
    for (const path of paths) {
      if (path.ring) {
        const exits = this.ringExits.get(path.junction) ?? [];
        for (const id of path.succ) if (!paths[id]!.ring) exits.push(id);
        this.ringExits.set(path.junction, exits);
      }
      if (!CAMPOS_TRAFFIC && path.edgeId.startsWith('campos|')) continue;
      if (path.kind !== 'lane' || path.portalBound && !placePath(path) || path.terminal || covered && !covered[path.id]) continue;
      const from = this.mass;
      this.mass += path.length * this.weightOf(path.id);
      const source = { path, from, to: this.mass };
      this.sources.push(source);
      if (covered && !before?.[path.id]) fresh.push(source);
    }
    for (const [junction, exits] of this.ringExits) {
      const open = exits.filter(id => !paths[id]!.deadBound);
      if (open.length) this.ringExits.set(junction, open);
    }
    return fresh;
  }

  sync(covered: Uint8Array): void {
    const fresh = this.rebuild(covered);
    if (!this.seeded) return;
    const keep = (c: PopulationCar): boolean => c.car !== null || covered[c.path] === 1 && !this.paths[c.path]!.terminal;
    for (const c of this.cars) if (c.identity && !keep(c)) this.identities.delete(c.identity.source);
    this.cars.splice(0, this.cars.length, ...this.cars.filter(keep));
    for (const group of this.groups) group.splice(0, group.length, ...group.filter(keep));
    this.cars.forEach(c => { if (!c.car) c.next = this.next(c.path, c); });
    if (this.roster) this.nextRefresh = 0;
    else if (this.pickType) this.populate(fresh, this.pickType);
  }

  /** Ghosts wait around the player and around the edge, the point where the road ahead leaves the screen. */
  seed(pickType: () => VehicleType, x = 0, z = 0, edgeX = x, edgeZ = z, onScreen?: OnScreen): void {
    if (this.roster) {
      const { focus } = this;
      if (this.seeded && this.time < this.nextRefresh && (x - focus.x) ** 2 + (z - focus.z) ** 2 < 40 ** 2
        && (edgeX - focus.edgeX) ** 2 + (edgeZ - focus.edgeZ) ** 2 < 40 ** 2) return;
      this.seeded = true;
      Object.assign(focus, { x, z, edgeX, edgeZ });
      this.onScreen = onScreen;
      this.nextRefresh = this.time + 5;
      this.fillNearby(this.roster, pickType);
      return;
    }
    if (this.seeded) return;
    this.seeded = true;
    this.pickType = pickType;
    this.populate(this.sources, pickType);
  }

  /** Places the waiting cars again, all on the road that `closed` leaves open. Cars just hidden keep their place. */
  refill(pickType: () => VehicleType, x: number, z: number, closed: OnScreen): void {
    if (this.roster) for (const c of [...this.cars]) if (!c.car && this.switchable(c) && closed(c.x, c.z, c.y)) this.forget(c);
    this.nextRefresh = 0;
    this.seed(pickType, x, z, x, z, closed);
    this.nextRefresh = 0;
  }

  private fillNearby(roster: NonNullable<StreetPopulation['roster']>, pickType: () => VehicleType): void {
    const candidates: { d2: number; path: StreetPath; s: number; existing?: PopulationCar }[] = [];
    for (const c of this.cars) {
      if (!c.car) candidates.push({ d2: this.distanceSquared(c.x, c.z, c.y), path: this.paths[c.path]!, s: c.s, existing: c });
    }
    for (const { path } of this.sources) {
      const lane = roster.laneKey(path.id);
      if (!lane) continue;
      const spacing = populationSpacing(path.rank);
      const first = firstTrafficStation(roster.seed, lane, path.rank);
      let seg = 0;
      for (let bin = 0; ; bin++) {
        const s = first + bin * spacing;
        if (s >= path.length) break;
        if (this.identities.has(lane + ':' + bin)) continue;
        while (seg < path.xs.length - 2 && path.cum[seg + 1]! < s) seg++;
        const offset = s - path.cum[seg]!;
        const d2 = this.distanceSquared(path.xs[seg]! + offset * path.fx[seg]!, path.zs[seg]! + offset * path.fz[seg]!, path.ys[seg]!);
        if (d2 < Infinity) candidates.push({ d2, path, s });
      }
    }
    candidates.sort((a, b) => a.d2 - b.d2);
    for (let i = MAX_GHOSTS; i < candidates.length; i++) {
      const c = candidates[i]!.existing;
      if (c) this.forget(c);
    }
    for (const slot of candidates.slice(0, MAX_GHOSTS)) {
      if (!slot.existing) this.spawnAt(slot.path, slot.s, pickType);
    }
  }

  // No car may appear on screen, so a ghost there only takes the place of a useful one.
  private distanceSquared(x: number, z: number, y: number): number {
    if (this.onScreen?.(x, z, y)) return Infinity;
    const { focus } = this;
    return Math.min((x - focus.x) ** 2 + (z - focus.z) ** 2, (x - focus.edgeX) ** 2 + (z - focus.edgeZ) ** 2);
  }

  private forget(c: PopulationCar): void {
    if (c.identity) this.identities.delete(c.identity.source);
    this.retire(c);
  }

  private trimGhosts(): void {
    if (!this.roster || this.cars.length <= MAX_GHOSTS) return;
    let count = 0, farthest: PopulationCar | undefined, maxDistance = -1;
    for (const c of this.cars) {
      if (c.car) continue;
      count++;
      const d2 = this.distanceSquared(c.x, c.z, c.y);
      if (d2 > maxDistance) { maxDistance = d2; farthest = c; }
    }
    if (count > MAX_GHOSTS && farthest) this.forget(farthest);
  }

  private populate(sources: readonly Source[], pickType: () => VehicleType): void {
    let offset = Math.random();
    for (const { path, from, to } of sources) {
      const span = to - from;
      let point = offset;
      for (; point < span; point++) this.spawnAt(path, point / this.weightOf(path.id), pickType);
      offset = point - span;
    }
  }

  private spawnAt(path: StreetPath, s: number, pickType: () => VehicleType): void {
    const lane = this.roster?.laneKey(path.id);
    const source = lane && lane + ':' + Math.floor(s / populationSpacing(path.rank));
    const identity = source && this.roster ? { source, ...trafficAppearance(this.roster.seed, source) } : undefined;
    if (identity && this.identities.has(identity.source)) return;
    const type = identity?.type ?? pickType();
    if (path.turnRadius !== undefined && path.turnRadius < minimumRadius(type)) return;
    if (identity) this.identities.add(identity.source);
    const c: PopulationCar = {
      id: this.id++, identity, type, car: null, path: path.id, s,
      seg: 0, next: -1, ringExit: -1, speed: this.cruise(type, path), x: 0, y: 0, z: 0, angle: 0, switchedAt: -Infinity,
    };
    c.next = this.next(path.id, c);
    this.groups[this.cars.length % GROUPS]!.push(c);
    this.cars.push(c);
    this.place(c);
  }

  reset(): void {
    this.identities.clear();
    this.cars.length = 0;
    for (const group of this.groups) group.length = 0;
    this.time = 0;
    this.seeded = false;
    this.id = 0;
    this.remainder = 0;
    this.group = 0;
  }

  switchable(c: PopulationCar): boolean {
    return this.time - c.switchedAt >= STREET_TIER_COOLDOWN;
  }

  promote(c: PopulationCar, v: Vehicle): void {
    c.car = v;
    c.switchedAt = this.time;
  }

  demote(c: PopulationCar, path: number, s: number, seg: number, next: number, speed: number): void {
    c.car = null;
    c.path = path;
    c.s = clamp(s, 0, this.paths[path]!.length);
    c.seg = seg;
    c.next = next;
    c.speed = Math.max(0, speed);
    c.switchedAt = this.time;
    this.place(c);
    this.trimGhosts();
  }

  retire(c: PopulationCar): void {
    const group = this.groups.find(entries => entries.includes(c));
    if (group) group.splice(group.indexOf(c), 1);
    const index = this.cars.indexOf(c);
    if (index >= 0) this.cars.splice(index, 1);
  }

  replace(c: PopulationCar, type: VehicleType): void {
    c.id = this.id++;
    c.type = c.identity?.type ?? type;
    c.car = null;
    c.switchedAt = -Infinity;
    this.restart(c);
    this.place(c);
    this.trimGhosts();
  }

  advance(dt: number, signals: StreetSignalsApi | undefined): void {
    this.time += dt;
    this.remainder += dt;
    while (this.remainder + 1e-9 >= TICK) {
      this.remainder -= TICK;
      for (const c of this.groups[this.group]!) if (!c.car) this.step(c, TICK * GROUPS, signals);
      this.group = (this.group + 1) % GROUPS;
    }
  }

  next(id: number, route: Pick<PopulationCar, 'ringExit'> & Partial<Pick<PopulationCar, 'type' | 'car'>>): number {
    const path = this.paths[id]!;
    if (path.ring) {
      if (route.ringExit < 0) route.ringExit = this.pick(this.ringExits.get(path.junction)!);
      return path.succ.includes(route.ringExit) ? route.ringExit : path.succ[0] ?? -1;
    }
    route.ringExit = -1;
    const type = route.car?.type ?? route.type;
    if (path.turnRadius === undefined || !type) return this.pick(path.prefer);
    const radius = route.car ? route.car.wheelbase/Math.tan(route.car.spec.steerMax) : minimumRadius(type);
    const length = type === 'semi' ? SEMI_TRAIN_LEN : CONFIG.VEHICLES[type].len;
    let count = 0, selected = -1, best = -1;
    for (const id of path.prefer) {
      const turn = this.paths[id]!;
      if ((turn.turnRadius ?? Infinity) < radius) continue;
      const exit = turn.kind === 'connector' ? this.paths[turn.succ[0]!] : turn;
      const room = (exit?.length ?? 0) >= length + STREET_STOP_MARGIN;
      const score = (room ? 2 : 0) + ((turn.turnRadius ?? Infinity) >= radius*1.25 ? 1 : 0);
      if (score < best) continue;
      if (score > best) { best = score; count = 0; }
      count++;
      if (count === 1 || Math.random()*count < 1) selected = id;
    }
    return selected;
  }

  private pick(prefer: Int32Array | readonly number[]): number {
    if (prefer.length < 2) return prefer[0] ?? -1;
    let total = 0;
    for (const successor of prefer) total += this.weightOf(successor);
    let pick = Math.random() * total;
    for (const successor of prefer) {
      pick -= this.weightOf(successor);
      if (pick <= 0) return successor;
    }
    return prefer[prefer.length - 1]!;
  }

  private weightOf(id: number): number {
    const known = this.weights[id]!;
    return known >= 0 ? known : (this.weights[id] = this.weight(this.paths[id]!));
  }

  private weight(path: StreetPath): number {
    const exit = path.kind === 'lane' ? path : this.paths[path.succ[0]!];
    return 1 / (ROUTE_SPACING[exit?.rank ?? path.rank] ?? 30);
  }

  private cruise(type: VehicleType, path: StreetPath): number {
    if (path.laneSlot) return laneCruise(path, 1, CONFIG.VEHICLES[type].maxSpeed);
    return Math.min(path.speedLimit, CONFIG.VEHICLES[type].maxSpeed * 0.65);
  }

  private step(c: PopulationCar, dt: number, signals: StreetSignalsApi | undefined): void {
    let path = this.paths[c.path]!;
    c.speed = Math.min(this.cruise(c.type, path), c.speed + 2 * dt);
    let travel = c.speed * dt;
    const halfLen = CONFIG.VEHICLES[c.type].len * 0.5;
    for (;;) {
      const remaining = path.length - c.s;
      if (signals && path.kind === 'lane' && this.paths[c.next]?.kind === 'connector') {
        signals.demand(path.id, remaining - halfLen);
        const gap = Math.max(0, remaining - halfLen - STREET_STOP_MARGIN);
        if (signals.color(path.id) !== 'green') {
          const timeLeft = c.speed > 0 ? travel / c.speed : 0;
          c.speed = Math.min(c.speed, Math.sqrt(2 * signalApproachBrake(CONFIG.VEHICLES[c.type].brake) * gap));
          travel = c.speed * timeLeft;
          if (travel >= gap) {
            c.s += gap;
            c.speed = 0;
            break;
          }
        }
      }
      if (travel < remaining) {
        c.s += travel;
        break;
      }
      if (c.next < 0 || this.covered && !this.covered[c.next]) {
        this.restart(c);
        break;
      }
      travel -= remaining;
      c.path = c.next;
      c.s = 0;
      c.seg = 0;
      c.next = this.next(c.path, c);
      path = this.paths[c.path]!;
    }
    this.place(c);
  }

  private restart(c: PopulationCar): void {
    const point = Math.random() * this.mass;
    let source = this.sources.find(s => point < s.to);
    if (source?.path.turnRadius !== undefined && source.path.turnRadius < minimumRadius(c.type)) {
      const radius = minimumRadius(c.type);
      source = this.sources.find(s => (s.path.turnRadius ?? Infinity) >= radius);
      if (!source) return;
      c.s = Math.random()*source.path.length;
    } else if (source) c.s = (point-source.from)/this.weightOf(source.path.id);
    if (!source) return;
    c.path = source.path.id;
    c.seg = 0;
    c.next = this.next(c.path, c);
    c.speed = this.cruise(c.type, source.path);
  }

  private place(c: PopulationCar): void {
    const path = this.paths[c.path]!;
    let k = c.seg;
    while (k < path.xs.length - 2 && path.cum[k + 1]! < c.s) k++;
    c.seg = k;
    const u = clamp((c.s - path.cum[k]!) / (path.cum[k + 1]! - path.cum[k]!), 0, 1);
    c.x = lerp(path.xs[k]!, path.xs[k + 1]!, u);
    c.y = lerp(path.ys[k]!, path.ys[k + 1]!, u);
    c.z = lerp(path.zs[k]!, path.zs[k + 1]!, u);
    c.angle = lerp(path.angle[k]!, path.angle[k + 1]!, u);
  }
}
