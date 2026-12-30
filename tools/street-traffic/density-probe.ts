import { CONFIG } from '../../src/app/models/constants';
import { rushFactor } from '../../src/app/models/daytime';
import { lerp } from '../../src/app/models/utils';
import type { Vehicle } from '../../src/app/models/vehicle';
import type { VehicleType } from '../../src/app/models/types';
import { trailerCenter } from '../../src/app/services/traffic/trailer';
import { SEMI_TRAIN_LEN, SEMI_TRAILER_LEN } from '../../src/app/services/vehicles/stylized/semi/rig';
import { STREET_STOP_MARGIN } from '../../src/app/services/city/street-signals';
import { civilBudget, junctionMargin, type StreetTraffic } from '../../src/app/services/traffic/street/street-traffic';

// Copies of private constants in street-traffic.ts; re-sync when they change there.
const BUBBLE_SEARCH_RANGE = 290;
const ADMISSION_NEIGHBORS = 60;

export interface DensityOpts { readonly hour: number; readonly heat: number; readonly wave: number }

interface PopCar { car: unknown; x: number; y: number; z: number; path: number; s: number; angle: number; type: VehicleType }
interface PathLike { kind: string; terminal: boolean; portalBound: boolean; deadBound: boolean; length: number }
interface Internals {
  population: { cars: PopCar[]; switchable(c: PopCar): boolean };
  paths: PathLike[];
  deps: { graphics: { inView(x: number, z: number, margin: number): boolean }; cars: Vehicle[]; sensors: { fillNeighbors(x: number, z: number, r: number, ctx: unknown): void; neighbors: Vehicle[] } };
  promoteNearby: (player: Vehicle, visible: unknown, budget: number, count: number, bubble: unknown, ctx?: unknown) => void;
  promote: (c: PopCar, player: Vehicle, ctx?: unknown) => boolean;
  demoteOutside: (bubble: unknown) => void;
  bubble: (player: Vehicle) => unknown;
  inside: (x: number, z: number, y: number, bubble: unknown, margin: number) => boolean;
  blocksAdmission: (v: Vehicle, c: PopCar, fx: number, fz: number, front: number, rear: number, halfWidth: number) => boolean;
}

type Tally = Record<string, number>;

export function hoursOfRush(): { offPeak: number; peak: number } {
  let offPeak = 0, peak = 0;
  for (let h = 0; h < 24; h += 0.05) {
    if (rushFactor(h) < rushFactor(offPeak)) offPeak = h;
    if (rushFactor(h) > rushFactor(peak)) peak = h;
  }
  return { offPeak, peak };
}

export class DensityProbe {
  private readonly internals: Internals;
  private interval: Tally = {};
  private readonly total: Tally = {};
  private updates = { sum: 0, count: 0, max: 0 };
  private updatesTotal = { sum: 0, count: 0, max: 0 };
  private ticked = false;
  private called = false;
  maxBound = 0;

  constructor(traffic: StreetTraffic, private readonly player: Vehicle, private readonly cars: Vehicle[], private readonly cops: Vehicle[], private readonly opts: DensityOpts) {
    this.internals = traffic as unknown as Internals;
    this.wrap();
  }

  private bump(key: string, n = 1): void {
    this.interval[key] = (this.interval[key] ?? 0) + n;
    this.total[key] = (this.total[key] ?? 0) + n;
  }

  private wrap(): void {
    const t = this.internals;
    const demote = t.demoteOutside.bind(t);
    const nearby = t.promoteNearby.bind(t);
    const promote = t.promote.bind(t);
    t.demoteOutside = (bubble): void => { this.ticked = true; demote(bubble); };
    t.promoteNearby = (player, visible, budget, count, bubble, ctx): void => {
      this.called = true;
      this.bump('calls');
      if (t.population.cars.length === 0) this.bump('populationEmpty');
      const attemptsBefore = this.total['attempts'] ?? 0;
      let eligible = 0;
      if (ctx) eligible = this.classify(player, bubble);
      if (eligible === 0) this.bump('callsNoCandidate');
      nearby(player, visible, budget, count, bubble, ctx);
      const tried = (this.total['attempts'] ?? 0) - attemptsBefore;
      if (eligible > tried) this.bump('untried', eligible - tried);
    };
    t.promote = (c, player, ctx): boolean => {
      this.bump('attempts');
      const ok = promote(c, player, ctx);
      if (ok) { this.bump('successes'); return true; }
      this.bump(`fail:${this.failReason(c, player, ctx)}`);
      return false;
    };
  }

  private classify(player: Vehicle, bubble: unknown): number {
    const t = this.internals;
    let eligible = 0;
    for (const c of t.population.cars) {
      if (c.car || !t.population.switchable(c)) { this.bump('cand:occupied'); continue; }
      const path = t.paths[c.path]!;
      if (path.kind !== 'lane' || path.terminal || path.portalBound) { this.bump('cand:notLane'); continue; }
      if ((c.x - player.pos.x) ** 2 + (c.z - player.pos.y) ** 2 > BUBBLE_SEARCH_RANGE ** 2) { this.bump('cand:tooFar'); continue; }
      if (!t.inside(c.x, c.z, c.y, bubble, 0)) { this.bump('cand:outsideBubble'); continue; }
      if (t.deps.graphics.inView(c.x, c.z, 0)) { this.bump('cand:inView'); continue; }
      this.bump('cand:eligible');
      eligible++;
    }
    return eligible;
  }

  private failReason(c: PopCar, player: Vehicle, ctx: unknown): string {
    const t = this.internals;
    const { cars, graphics, sensors } = t.deps;
    const path = t.paths[c.path]!;
    const spec = CONFIG.VEHICLES[c.type];
    const front = spec.len * 0.5;
    const rear = c.type === 'semi' ? SEMI_TRAIN_LEN - front : front;
    const margin = junctionMargin(path.length, front, rear);
    if (margin < 0 || c.s < rear + margin || path.length - c.s < front + Math.min(margin, STREET_STOP_MARGIN)) return 'junctionMargin';
    if (c.type === 'semi' && path.deadBound) return 'semiDeadBound';
    const fx = Math.sin(c.angle), fz = Math.cos(c.angle);
    const halfWidth = spec.wid * 0.5;
    const tr = c.type === 'semi' ? trailerCenter(c.x, c.z, c.angle) : null;
    if (ctx && (graphics.inView(c.x, c.z, Math.hypot(front, halfWidth)) || tr && graphics.inView(tr.x, tr.z, Math.hypot(SEMI_TRAILER_LEN * 0.5, halfWidth)))) return 'inView';
    if (Math.hypot(c.x - player.pos.x, c.z - player.pos.y) < CONFIG.TRAFFIC_SPAWN_CLEAR + rear + player.halfLen) return 'tooClose';
    const blocks = (v: Vehicle): boolean => t.blocksAdmission(v, c, fx, fz, front, rear, halfWidth);
    if (cars.some(blocks) || blocks(player)) return 'blocksAdmission';
    if (ctx) {
      sensors.fillNeighbors(c.x, c.z, ADMISSION_NEIGHBORS, ctx);
      if (sensors.neighbors.some(blocks)) return 'blocksAdmission';
    }
    return 'makeCarNull';
  }

  budgetFor(): { rush: number; budget: number; spawnRate: number } {
    const rush = rushFactor(this.opts.hour);
    return {
      rush,
      budget: civilBudget(rush, this.cops.length),
      spawnRate: CONFIG.TRAFFIC_SPAWN_RATE * lerp(CONFIG.RUSH_SPAWN_FLOOR, 1, rush),
    };
  }

  afterUpdate(budget: number, ms: number): void {
    for (const u of [this.updates, this.updatesTotal]) { u.sum += ms; u.count++; u.max = Math.max(u.max, ms); }
    if (this.ticked && !this.called && this.cars.length >= budget) this.bump('atBudget');
    this.ticked = this.called = false;
    const civilians = this.civilians();
    this.maxBound = Math.max(this.maxBound, civilians + this.cops.length);
  }

  private civilians(): number {
    let n = 0;
    for (const v of this.cars) if (!v.isTrailer) n++;
    return n;
  }

  private near(r: number): number {
    let n = 0;
    for (const v of this.cars) if (!v.isTrailer && (v.pos.x - this.player.pos.x) ** 2 + (v.pos.y - this.player.pos.y) ** 2 <= r * r) n++;
    return n;
  }

  log(seconds: number, budget: number, rush: number, final = false): string {
    const tally = final ? this.total : this.interval;
    const keys = Object.keys(tally).sort().map(k => `${k}=${tally[k]}`).join(' ');
    const u = final ? this.updatesTotal : this.updates;
    const line = `t=${seconds.toFixed(0)}s${final ? ' TOTAL' : ''} hour=${this.opts.hour.toFixed(2)} rush=${rush.toFixed(2)} heat=${this.opts.heat} police=${this.cops.length} budget=${budget} civ=${this.civilians()} near120=${this.near(120)} bound=${this.civilians() + this.cops.length} updMs=${(u.sum / Math.max(1, u.count)).toFixed(3)}/${u.max.toFixed(2)} | ${keys}`;
    if (!final) { this.interval = {}; this.updates = { sum: 0, count: 0, max: 0 }; }
    return line;
  }

  summary(): Tally { return this.total; }
}
