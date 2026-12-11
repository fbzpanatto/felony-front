import { CONFIG } from '../../../models/constants';
import type { VehicleType } from '../../../models/types';
import { clamp, lerp } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import { signalApproachBrake, STREET_STOP_MARGIN, type StreetSignalsApi } from '../../city/street-signals';
import type { StreetPath } from './lane-graph';

const SPACING = [180, 100, 50, 30] as const;
const GROUPS = 4;
const TICK = 0.05;
export const STREET_TIER_COOLDOWN = 5;

interface Source { readonly path: StreetPath; readonly from: number; readonly to: number }

export interface PopulationCar {
  id: number;
  type: VehicleType;
  car: Vehicle | null;
  path: number;
  s: number;
  seg: number;
  next: number;
  ringExit: number;
  speed: number;
  x: number;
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
  private id = 0;
  private remainder = 0;
  private group = 0;

  constructor(private readonly paths: readonly StreetPath[]) {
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
      if (path.kind !== 'lane' || path.portalBound || path.terminal || covered && !covered[path.id]) continue;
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
    this.cars.splice(0, this.cars.length, ...this.cars.filter(keep));
    for (const group of this.groups) group.splice(0, group.length, ...group.filter(keep));
    this.cars.forEach(c => { if (!c.car) c.next = this.next(c.path, c); });
    if (this.pickType) this.populate(fresh, this.pickType);
  }

  seed(pickType: () => VehicleType): void {
    if (this.seeded) return;
    this.seeded = true;
    this.pickType = pickType;
    let source = 0;
    for (let point = Math.random(); point < this.mass; point++) {
      while (point >= this.sources[source]!.to) source++;
      const { path, from } = this.sources[source]!;
      this.spawnAt(path, (point - from) / this.weightOf(path.id), pickType);
    }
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
    const type = pickType();
    const c: PopulationCar = {
      id: this.id++, type, car: null, path: path.id, s,
      seg: 0, next: -1, ringExit: -1, speed: this.cruise(type, path), x: 0, z: 0, angle: 0, switchedAt: -Infinity,
    };
    c.next = this.next(path.id, c);
    this.groups[this.cars.length % GROUPS]!.push(c);
    this.cars.push(c);
    this.place(c);
  }

  reset(): void {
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
  }

  replace(c: PopulationCar, type: VehicleType): void {
    c.id = this.id++;
    c.type = type;
    c.car = null;
    c.switchedAt = -Infinity;
    this.restart(c);
    this.place(c);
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

  next(id: number, route: Pick<PopulationCar, 'ringExit'>): number {
    const path = this.paths[id]!;
    if (path.ring) {
      if (route.ringExit < 0) route.ringExit = this.pick(this.ringExits.get(path.junction)!);
      return path.succ.includes(route.ringExit) ? route.ringExit : path.succ[0] ?? -1;
    }
    route.ringExit = -1;
    return this.pick(path.prefer);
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
    return 1 / (SPACING[exit?.rank ?? path.rank] ?? SPACING[3]);
  }

  private cruise(type: VehicleType, path: StreetPath): number {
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
    const source = this.sources.find(s => point < s.to);
    if (!source) return;
    c.path = source.path.id;
    c.s = (point - source.from) / this.weightOf(c.path);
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
    c.z = lerp(path.zs[k]!, path.zs[k + 1]!, u);
    c.angle = lerp(path.angle[k]!, path.angle[k + 1]!, u);
  }
}
