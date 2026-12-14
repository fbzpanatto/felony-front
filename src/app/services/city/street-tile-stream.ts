import type { StreetTile } from '../../models/organic-street-region';
import { plainStreetTileCity, type StreetMemoEntries, type StreetTileCity } from '../../models/organic-street-tile-city';
import { CITY_TILE_RADIUS, TILE_DEPTH_M, TILE_WIDTH_M, tileKind, WORLD_VERSION } from '../../models/world-descriptor';
import type { StreetTileLanes } from '../traffic/street/lane-graph';
import type { StreetStreamJob, StreetStreamReply } from './street-stream-jobs';

export const MAX_WORKERS = 6;
export const RESIDENT_RADIUS = 2;
export const NET_RADIUS = 2;
const PRELOAD_DOT = 0.5;
const KEEP_RADIUS = RESIDENT_RADIUS + 2;
const CITY_CAP = 49;
const HOME_PIN_RADIUS = 1;
const AFFINITY_SLACK = 5;
const COLD_GAP = 99;
const MAX_CRASH_RETRIES = 2;

export interface WorkerLike {
  onmessage: ((event: MessageEvent<StreetStreamReply>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  postMessage(job: StreetStreamJob): void;
  terminate(): void;
}

export interface StreamHooks {
  onTile(city: StreetTileCity, lanes: StreetTileLanes | null): void;
  onNatives?(entries: NonNullable<Extract<StreetStreamReply, { kind: 'city' }>['natives']>): void;
  onEvict(key: string): void;
}

export interface StreamCounters {
  readonly requested: number;
  readonly built: number;
  readonly evicted: number;
  readonly regenerated: number;
  readonly staleDropped: number;
  readonly streamingFailures: number;
  readonly stitchMisses: number;
  readonly droppedInView: number;
  readonly unstitchedPorts: number;
  readonly active: readonly string[];
  readonly held: readonly string[];
  readonly failed: readonly string[];
  readonly fallbacks: readonly string[];
}

interface StreamGlobals { __streamForceLate?: string; __streetStream?: StreetTileStream }

interface InFlight {
  readonly key: string;
  readonly epoch: number;
  readonly kind: JobKind;
  readonly i: number;
  readonly j: number;
  readonly worker: WorkerLike;
}

type JobKind = 'net' | 'patch' | 'city';

interface Slot { readonly i: number; readonly j: number; readonly rank: number }

const tileKey = (i: number, j: number): string => `${i},${j}`;
const ring = (i: number, j: number, ci: number, cj: number): number => Math.max(Math.abs(i - ci), Math.abs(j - cj));

function spawnWorker(): WorkerLike {
  return new Worker(new URL('./street-region.worker', import.meta.url), { type: 'module' }) as unknown as WorkerLike;
}

function poolSize(): number {
  return Math.max(1, Math.min(MAX_WORKERS, (typeof navigator === 'undefined' ? 2 : navigator.hardwareConcurrency || 2) - 1));
}

export class StreetTileStream {
  respawnPin: { readonly i: number; readonly j: number } | null = null;
  private readonly nets = new Map<string, StreetTile>();
  private readonly cities = new Map<string, StreetTileCity>();
  private readonly everBuilt = new Set<string>();
  private readonly failed = new Set<string>();
  private readonly patched = new Set<string>();
  private readonly fallbacks = new Set<string>();
  private readonly crashes = new Map<string, number>();
  private readonly sharedCorners = new Map<string, StreetMemoEntries['corners'][number][1]>();
  private readonly sharedRows = new Map<string, StreetMemoEntries['rows'][number][1]>();
  private readonly held = new Map<string, { readonly city: StreetTileCity; readonly lanes: StreetTileLanes | null }>();
  private readonly flying = new Map<number, InFlight>();
  private readonly flightKeys = new Set<string>();
  private readonly idle: WorkerLike[] = [];
  private readonly lastTile = new Map<WorkerLike, { i: number; j: number }>();
  private workers: WorkerLike[] = [];
  private epoch = 0;
  private dirty = true;
  private nextId = 0;
  private radius = RESIDENT_RADIUS;
  private centre = { i: 0, j: 0, hx: 0, hz: 0 };
  private requested = 0;
  private built = 0;
  private evicted = 0;
  private regenerated = 0;
  private staleDropped = 0;
  private streamingFailures = 0;

  constructor(private readonly seed: string, private readonly hooks: StreamHooks, private readonly spawn: () => WorkerLike = spawnWorker, private readonly size = poolSize()) {
    (globalThis as StreamGlobals).__streetStream = this;
  }

  counters(): StreamCounters {
    return { requested: this.requested, built: this.built, evicted: this.evicted, regenerated: this.regenerated, staleDropped: this.staleDropped,
      streamingFailures: this.streamingFailures, stitchMisses: 0, droppedInView: 0, unstitchedPorts: 0, active: [...this.cities.keys()], held: [...this.held.keys()], failed: [...this.failed], fallbacks: [...this.fallbacks] };
  }

  has(i: number, j: number): boolean {
    return this.cities.has(tileKey(i, j));
  }

  noteFailure(): void {
    this.streamingFailures++;
  }

  update(i: number, j: number, hx: number, hz: number, radius = RESIDENT_RADIUS): void {
    const { centre } = this;
    if (i !== centre.i || j !== centre.j || Math.sign(hx) !== Math.sign(centre.hx) || Math.sign(hz) !== Math.sign(centre.hz) || radius !== this.radius) this.dirty = true;
    this.centre = { i, j, hx, hz };
    this.radius = radius;
    this.release();
    this.evict();
    if (this.dirty) this.pump();
  }

  dispose(): void {
    this.epoch++;
    for (const worker of this.workers) worker.terminate();
    this.workers = [];
    this.idle.length = 0;
    this.flying.clear();
    this.flightKeys.clear();
    this.held.clear();
    const global = globalThis as StreamGlobals;
    if (global.__streetStream === this) delete global.__streetStream;
  }

  private key(kind: JobKind, i: number, j: number): string {
    return `${this.epoch}|${this.seed}|${WORLD_VERSION}|${kind}|${i},${j}`;
  }

  private slots(): Slot[] {
    const { i: ci, j: cj, hx, hz } = this.centre;
    const reach = this.radius + (hx || hz ? 1 : 0);
    const slots: Slot[] = [];
    for (let j = cj - reach; j <= cj + reach; j++) for (let i = ci - reach; i <= ci + reach; i++) {
      if (tileKind(i, j) !== 'street-city') continue;
      const dx = (i - ci) * TILE_WIDTH_M, dz = (j - cj) * TILE_DEPTH_M;
      const length = Math.hypot(dx, dz);
      const ahead = length === 0 ? 1 : (dx * hx + dz * hz) / length;
      const distance = ring(i, j, ci, cj);
      if (distance > this.radius && ahead < PRELOAD_DOT) continue;
      slots.push({ i, j, rank: distance * 4 - ahead });
    }
    if (cj < -CITY_TILE_RADIUS && !slots.some(s => !s.i && s.j === -CITY_TILE_RADIUS)) {
      slots.push({ i: 0, j: -CITY_TILE_RADIUS, rank: 20 });
    }
    return slots.sort((a, b) => a.rank - b.rank);
  }

  private missingNet(i: number, j: number): { i: number; j: number } | null {
    for (let nj = j - NET_RADIUS; nj <= j + NET_RADIUS; nj++) for (let ni = i - NET_RADIUS; ni <= i + NET_RADIUS; ni++) {
      if (tileKind(ni, nj) !== 'street-city') continue;
      const key = tileKey(ni, nj);
      if (!this.nets.has(key) && !this.failed.has(key) && !this.isFlying('net', ni, nj)) return { i: ni, j: nj };
    }
    return null;
  }

  private isFlying(kind: JobKind, i: number, j: number): boolean {
    return this.flightKeys.has(this.key(kind, i, j));
  }

  private netsOf(i: number, j: number, radius = NET_RADIUS): StreetTile[] | null {
    const found: StreetTile[] = [];
    for (let nj = j - radius; nj <= j + radius; nj++) for (let ni = i - radius; ni <= i + radius; ni++) {
      if (tileKind(ni, nj) !== 'street-city') continue;
      const net = this.nets.get(tileKey(ni, nj));
      if (!net) return null;
      found.push(net);
    }
    return found;
  }

  private patchTiles(i: number, j: number): { i: number; j: number }[] {
    const tiles: { i: number; j: number }[] = [];
    for (let nj = j - 1; nj <= j + 1; nj++) for (let ni = i - 1; ni <= i + 1; ni++) if (tileKind(ni, nj) === 'street-city') tiles.push({ i: ni, j: nj });
    return tiles;
  }

  private memoFor(i: number, j: number): StreetMemoEntries {
    const prefix = `${this.seed}/`;
    const corners: StreetMemoEntries['corners'][number][] = [];
    for (let cj = j - 2; cj <= j + 1; cj++) for (let ci = i - 2; ci <= i + 1; ci++) {
      const key = `${prefix}${ci},${cj}`;
      if (this.sharedCorners.has(key)) corners.push([key, this.sharedCorners.get(key)!]);
    }
    const rows: StreetMemoEntries['rows'][number][] = [];
    for (const tile of this.patchTiles(i, j)) {
      const key = `${prefix}${tileKey(tile.i, tile.j)}`;
      const row = this.sharedRows.get(key);
      if (row) rows.push([key, row]);
    }
    return { corners, rows };
  }

  private blockedByNet(i: number, j: number): boolean {
    for (let nj = j - NET_RADIUS; nj <= j + NET_RADIUS; nj++) for (let ni = i - NET_RADIUS; ni <= i + NET_RADIUS; ni++) if (this.failed.has(tileKey(ni, nj))) return true;
    return false;
  }

  private fallback(i: number, j: number, reason: string): void {
    const key = tileKey(i, j);
    const net = this.nets.get(key) ?? this.nets.values().next().value;
    if (!net || this.cities.has(key)) return;
    if (!this.fallbacks.has(key)) console.warn(`Street stream: tile ${key} fell back to open ground (${reason})`);
    this.fallbacks.add(key);
    this.deliver(plainStreetTileCity(this.seed, i, j, net.network), null);
  }

  private plan(): { net: { i: number; j: number } | null; patches: { i: number; j: number; nets: StreetTile[] }[]; ready: { i: number; j: number; rank: number; nets: StreetTile[] }[] } {
    let wanted = this.slots().filter(({ i, j }) => {
      const key = tileKey(i, j);
      return !this.cities.has(key) && !this.held.has(key) && !this.isFlying('city', i, j);
    });
    for (const { i, j } of wanted) if (this.fallbacks.has(tileKey(i, j)) || this.blockedByNet(i, j)) this.fallback(i, j, 'a neighbouring net failed');
    wanted = wanted.filter(({ i, j }) => !this.cities.has(tileKey(i, j)));
    const ready = wanted.flatMap(({ i, j, rank }) => {
      const nets = this.netsOf(i, j);
      return nets ? [{ i, j, rank, nets }] : [];
    });
    const near = ready.filter(tile => tile.rank <= ready[0]!.rank + AFFINITY_SLACK);
    const patches = new Map<string, { i: number; j: number; nets: StreetTile[] }>();
    for (const { i, j } of near) for (const tile of this.patchTiles(i, j)) {
      const key = tileKey(tile.i, tile.j);
      if (this.patched.has(key) || patches.has(key) || this.isFlying('patch', tile.i, tile.j)) continue;
      const nets = this.netsOf(tile.i, tile.j, 1);
      if (nets) patches.set(key, { ...tile, nets });
    }
    if (patches.size) return { net: null, patches: [...patches.values()], ready: [] };
    const warm = near.filter(({ i, j }) => this.patchTiles(i, j).every(tile => this.patched.has(tileKey(tile.i, tile.j))));
    if (warm.length) return { net: null, patches: [], ready: warm };
    for (const { i, j } of wanted) {
      const gap = this.missingNet(i, j);
      if (gap) return { net: gap, patches: [], ready: [] };
    }
    return { net: null, patches: [], ready: [] };
  }

  private spawnWorker(): WorkerLike {
    const made = this.spawn();
    made.onmessage = ({ data }) => this.receive(made, data);
    made.onerror = event => this.crash(made, event);
    this.workers.push(made);
    return made;
  }

  private pairCity(ready: { i: number; j: number }[]): { worker: WorkerLike; tile: { i: number; j: number } } | null {
    let best: { worker: WorkerLike; tile: { i: number; j: number }; gap: number } | null = null;
    for (const worker of this.idle) {
      const last = this.lastTile.get(worker);
      for (const tile of ready) {
        const gap = last ? ring(tile.i, tile.j, last.i, last.j) : COLD_GAP;
        if (!best || gap < best.gap) best = { worker, tile, gap };
      }
    }
    if (best && (best.gap < COLD_GAP || this.workers.length >= this.size)) return best;
    if (this.workers.length < this.size) return { worker: this.spawnWorker(), tile: ready[0]! };
    return best;
  }

  private pump(): void {
    for (;;) {
      const { net, patches, ready } = this.plan();
      const patch = patches[0];
      if (!net && !patch && !ready.length) {
        this.dirty = false;
        return;
      }
      const picked = net || patch
        ? { worker: this.idle.pop() ?? (this.workers.length < this.size ? this.spawnWorker() : null), tile: (net ?? patch)! }
        : this.pairCity(ready);
      if (!picked?.worker) return;
      const { worker, tile } = picked;
      const at = this.idle.indexOf(worker);
      if (at >= 0) this.idle.splice(at, 1);
      const kind: JobKind = net ? 'net' : patch ? 'patch' : 'city';
      const id = this.nextId++;
      const key = this.key(kind, tile.i, tile.j);
      this.flightKeys.add(key);
      this.flying.set(id, { key, epoch: this.epoch, kind, i: tile.i, j: tile.j, worker });
      if (net) {
        worker.postMessage({ kind: 'net', id, seed: this.seed, i: tile.i, j: tile.j });
        continue;
      }
      if (patch) {
        worker.postMessage({ kind: 'patch', id, seed: this.seed, i: tile.i, j: tile.j, nets: patch.nets });
        continue;
      }
      this.requested++;
      this.lastTile.set(worker, tile);
      worker.postMessage({ kind: 'city', id, seed: this.seed, i: tile.i, j: tile.j, nets: ready.find(candidate => candidate.i === tile.i && candidate.j === tile.j)!.nets, memo: this.memoFor(tile.i, tile.j) });
    }
  }

  private receive(worker: WorkerLike, reply: StreetStreamReply): void {
    const job = this.flying.get(reply.id);
    this.flying.delete(reply.id);
    if (job) this.flightKeys.delete(job.key);
    this.idle.push(worker);
    this.dirty = true;
    if (job && job.epoch === this.epoch) this.accept(job, reply);
    else if (reply.kind === 'city') this.staleDropped++;
    this.pump();
  }

  private accept(job: InFlight, reply: StreetStreamReply): void {
    const key = tileKey(job.i, job.j);
    if (reply.kind === 'net') {
      if ('status' in reply.net) this.fail(key, `net ${reply.net.reason}`);
      else this.nets.set(key, reply.net);
      return;
    }
    if (reply.kind === 'patch') {
      this.patched.add(key);
      for (const [corner, delta] of reply.memo.corners) this.sharedCorners.set(corner, delta);
      for (const [row, delta] of reply.memo.rows) this.sharedRows.set(row, delta);
      return;
    }
    if (ring(job.i, job.j, this.centre.i, this.centre.j) > KEEP_RADIUS && !this.pinned(job.i, job.j)) {
      this.staleDropped++;
      return;
    }
    if ('status' in reply.city) {
      this.fallback(job.i, job.j, reply.city.reason);
      return;
    }
    this.hooks.onNatives?.(reply.natives ?? []);
    if ((globalThis as StreamGlobals).__streamForceLate === key) this.held.set(key, { city: reply.city, lanes: reply.lanes });
    else this.deliver(reply.city, reply.lanes);
  }

  private fail(key: string, reason: string): void {
    this.failed.add(key);
    this.streamingFailures++;
    console.warn(`Street stream: tile ${key} ${reason}`);
  }

  private crash(worker: WorkerLike, event: ErrorEvent): void {
    for (const [id, job] of this.flying) {
      if (job.worker !== worker) continue;
      this.flying.delete(id);
      this.flightKeys.delete(job.key);
      this.retryOrGiveUp(job);
    }
    this.streamingFailures++;
    console.warn('Street stream: worker failed', event.message);
    this.workers = this.workers.filter(candidate => candidate !== worker);
    this.idle.splice(0, this.idle.length, ...this.idle.filter(candidate => candidate !== worker));
    worker.terminate();
    this.dirty = true;
    this.pump();
  }

  private retryOrGiveUp(job: InFlight): void {
    const key = tileKey(job.i, job.j);
    const tries = (this.crashes.get(`${job.kind}|${key}`) ?? 0) + 1;
    this.crashes.set(`${job.kind}|${key}`, tries);
    if (tries < MAX_CRASH_RETRIES) return;
    if (job.kind === 'patch') this.patched.add(key);
    else if (job.kind === 'net') this.failed.add(key);
    else this.fallback(job.i, job.j, 'worker failed');
  }

  private deliver(city: StreetTileCity, lanes: StreetTileLanes | null): void {
    const key = tileKey(city.i, city.j);
    this.cities.set(key, city);
    this.built++;
    if (this.everBuilt.has(key)) this.regenerated++;
    this.everBuilt.add(key);
    this.hooks.onTile(city, lanes);
  }

  private release(): void {
    const late = (globalThis as StreamGlobals).__streamForceLate;
    for (const [key, { city, lanes }] of this.held) {
      if (key === late) continue;
      this.held.delete(key);
      if (ring(city.i, city.j, this.centre.i, this.centre.j) > KEEP_RADIUS) this.staleDropped++;
      else this.deliver(city, lanes);
    }
  }

  private forgetFarMemo(): void {
    const { i, j } = this.centre;
    const far = (key: string): boolean => {
      const [ti, tj] = key.slice(key.lastIndexOf('/') + 1).split(',').map(Number);
      return ring(ti!, tj!, i, j) > KEEP_RADIUS + 2;
    };
    for (const key of this.sharedCorners.keys()) if (far(key)) this.sharedCorners.delete(key);
    for (const key of this.sharedRows.keys()) if (far(key)) this.sharedRows.delete(key);
    for (const key of this.patched) if (far(key)) this.patched.delete(key);
  }

  private pinned(i: number, j: number): boolean {
    if (this.centre.j < -CITY_TILE_RADIUS && !i && j === -CITY_TILE_RADIUS) return true;
    const pin = this.respawnPin;
    return ring(i, j, 0, 0) <= HOME_PIN_RADIUS || pin !== null && ring(i, j, pin.i, pin.j) <= HOME_PIN_RADIUS;
  }

  private evict(): void {
    this.forgetFarMemo();
    const { i, j } = this.centre;
    const far = [...this.cities.values()].map(city => ({ city, distance: ring(city.i, city.j, i, j) })).sort((a, b) => b.distance - a.distance);
    for (const { city, distance } of far) {
      if (distance <= KEEP_RADIUS && this.cities.size <= CITY_CAP) break;
      if (distance <= RESIDENT_RADIUS) break;
      if (this.pinned(city.i, city.j)) continue;
      const key = tileKey(city.i, city.j);
      this.cities.delete(key);
      this.evicted++;
      this.hooks.onEvict(key);
    }
  }
}
