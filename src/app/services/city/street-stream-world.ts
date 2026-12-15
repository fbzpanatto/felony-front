import { CAMPOS_HOME, CAMPOS_SERVICES } from '../places/campos-town/town-services';
import { CONFIG } from '../../models/constants';
import type { StreetNetwork } from '../../models/organic-street-network';
import type { StreetTileCity } from '../../models/organic-street-tile-city';
import { gridServiceAt } from '../../models/service-grid';
import { CITY_TILE_RADIUS, cityBoundsM, WORLD_RADIUS_M, TILE_DEPTH_M, TILE_WIDTH_M, tileKind } from '../../models/world-descriptor';
import type { StreetFlyover } from '../../models/world-overpasses';
import type { GraphicsService } from '../graphics.service';
import { LaneAtlas } from '../traffic/street/lane-atlas';
import { GHOST, type StreetLaneGraph, type StreetTileLanes } from '../traffic/street/lane-graph';
import { StreetCityChunkSource, tileKeyOf } from './organic-street-chunks';
import { StreetGround, StreetGroundSet } from './street-ground';
import { signal } from '@angular/core';
import { refineStreetService, streetServices, type StreetServiceSpot } from './street-services';
import { StreetSignals } from './street-signals';
import { StreetSignalsHub } from './street-signals-hub';
import { streetSpawn, type StreetTileView, type StreetWorld } from './street-world';
import { adoptNativeReservations, warmAdoptedNatives } from './organic-district-native';
import { RESIDENT_RADIUS, StreetTileStream, type StreamCounters, type WorkerLike } from './street-tile-stream';

const ACTIVATION_MS = 3;
const HELD_ACTIVATION_MS = 14;
const LOOK_AHEAD_M = 80;
const BOOT_ACTIVATION_MS = 25;
const BOOT_RADIUS = 1;
const BOOT_TIMEOUT_MS = 120000;
const MIN_HEADING_STEP_M = 0.5;
const STILL_MS = 1000;
const MAX_STILL_STEP_MS = 100;

type Plan = { x: number; y: number };

interface Built { readonly city: StreetTileCity; readonly lanes: StreetTileLanes | null }

export interface StreamServiceHooks { moved(from: { readonly x: number; readonly z: number }, spot: StreetServiceSpot): void }

export interface StreamBoot {
  readonly world: StreetWorld;
  readonly ms: number;
}

const tileOf = (x: number, z: number): { i: number; j: number } => ({ i: Math.round(x / TILE_WIDTH_M), j: Math.round(z / TILE_DEPTH_M) });
const settle = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

export class StreetStreamWorld {
  readonly source: StreetCityChunkSource;
  readonly ground = new StreetGroundSet();
  readonly atlas = new LaneAtlas();
  readonly signals = new StreetSignalsHub(this.atlas, this.ground);
  readonly tiles = new Map<string, StreetTileView>();
  readonly services: StreetServiceSpot[] = gridSpots();
  onServiceMoved: StreamServiceHooks['moved'] | null = null;
  opening: ((x: number, z: number) => boolean) | null = null;
  private readonly stream: StreetTileStream;
  private readonly refined = new Set<StreetServiceSpot>();
  private respawn: StreetServiceSpot | null = null;
  private readonly moved = signal(0);
  private readonly queue: Built[] = [];
  private readonly removals: string[] = [];
  private readonly active = new Set<string>();
  private readonly pendingHits = new Set<string>();
  private running: { readonly key: string; readonly removing: boolean; readonly place?: true; readonly steps: Generator<void, void, void> } | null = null;
  private readonly placeJobs: { readonly key: string; readonly lanes: StreetTileLanes | null }[] = [];
  private exit: StreetTileLanes | null = null;
  private home: StreetTileCity | null = null;
  private last: { x: number; z: number } | null = null;
  private heading = { x: 0, z: 0 };
  private stillMs = 0;
  private lastNow = 0;
  private wanted: ReadonlySet<string> | null = null;
  private wantedFor = '';

  constructor(graphics: GraphicsService, readonly seed: string, spawn?: () => WorkerLike) {
    this.source = new StreetCityChunkSource(graphics, null, [], null, [], seed);
    this.stream = new StreetTileStream(seed, { onTile: (city, lanes) => this.queue.push({ city, lanes }), onNatives: adoptNativeReservations, onEvict: key => this.drop(key) }, spawn);
  }

  get exitLanes(): StreetTileLanes | null { return this.exit; }

  get travel(): { readonly x: number; readonly z: number } | null {
    return this.stillMs > STILL_MS || (this.heading.x === 0 && this.heading.z === 0) ? null : this.heading;
  }

  addPlaceLanes(key: string, lanes: StreetTileLanes): void {
    this.placeJobs.push({ key, lanes });
  }

  dropPlaceLanes(key: string): void {
    this.placeJobs.push({ key, lanes: null });
  }

  counters(): StreamCounters {
    const { stitchMisses, unstitchedPorts } = this.atlas.stats;
    return { ...this.stream.counters(), stitchMisses, unstitchedPorts, droppedInView: this.atlas.counters.droppedInView };
  }

  isActive(i: number, j: number): boolean {
    return this.active.has(tileKeyOf(i, j));
  }

  private camposOnly = false;

  bootCampos(): StreetWorld {
    this.camposOnly = true;
    this.services.splice(0, this.services.length, ...CAMPOS_SERVICES);
    for (const spot of this.services) this.refined.add(spot);
    const spawn = { x: CAMPOS_HOME.x, z: CAMPOS_HOME.z, angle: CAMPOS_HOME.yaw };
    return { seed: this.seed, source: this.source, spawn, ground: this.ground, lanes: this.atlas,
      extent: { minX: -WORLD_RADIUS_M, maxX: WORLD_RADIUS_M, minZ: -WORLD_RADIUS_M, maxZ: WORLD_RADIUS_M },
      signals: this.signals, services: this.services, buildings: [], tiles: this.tiles };
  }

  async boot(): Promise<StreamBoot> {
    const started = performance.now();
    const ring = [-1, 0, 1].flatMap(j => [-1, 0, 1].map(i => tileKeyOf(i, j)));
    while (!ring.every(key => this.active.has(key))) {
      if (performance.now() - started > BOOT_TIMEOUT_MS) throw new Error('A vizinhança inicial do stream de tiles não ficou pronta.');
      this.stream.update(0, 0, 0, 0, BOOT_RADIUS);
      this.activate(BOOT_ACTIVATION_MS);
      await settle();
    }
    return { world: this.worldFrom(this.home!), ms: performance.now() - started };
  }

  update(x: number, z: number): void {
    const now = performance.now();
    const step = this.last ? Math.hypot(x - this.last.x, z - this.last.z) : 0;
    this.stillMs = step >= MIN_HEADING_STEP_M ? 0 : this.stillMs + Math.min(now - this.lastNow, MAX_STILL_STEP_MS);
    this.lastNow = now;
    if (this.last && step >= MIN_HEADING_STEP_M) this.heading = { x: (x - this.last.x) / step, z: (z - this.last.z) / step };
    if (!this.last || step >= MIN_HEADING_STEP_M) this.last = { x, z };
    const { i, j } = tileOf(x, z);
    if (this.camposOnly) return this.activate(ACTIVATION_MS, x, z);
    this.stream.respawnPin = this.respawn && tileOf(this.respawn.x, this.respawn.z);
    this.stream.update(i, j, this.heading.x, this.heading.z, RESIDENT_RADIUS);
    this.refreshWanted(x, z);
    const starved = this.unready(x, z) || this.unready(x + this.heading.x * LOOK_AHEAD_M, z + this.heading.z * LOOK_AHEAD_M);
    this.activate(starved ? HELD_ACTIVATION_MS : ACTIVATION_MS, x, z);
  }

  pinRespawn(chunk: { readonly cx: number; readonly cy: number } | null): { readonly spot: StreetServiceSpot; readonly settled: boolean } | null {
    this.respawn = chunk && (this.services.find(spot => spot.chunk?.cx === chunk.cx && spot.chunk?.cy === chunk.cy) ?? null);
    return this.respawn && { spot: this.respawn, settled: this.refined.has(this.respawn) };
  }

  inStreetCity(x: number, z: number): boolean {
    const { i, j } = tileOf(x, z);
    return Math.abs(i) <= CITY_TILE_RADIUS && Math.abs(j) <= CITY_TILE_RADIUS;
  }

  holds(x: number, z: number): boolean {
    const at = tileOf(x, z);
    if (this.isActive(at.i, at.j) || tileKind(at.i, at.j) !== 'street-city') return false;
    this.touch(at.i, at.j);
    return true;
  }

  pushOut(pos: Plan, radius: number): { readonly nx: number; readonly nz: number } | null {
    const here = tileOf(pos.x, pos.y);
    const onOpenLand = tileKind(here.i, here.j) === 'open';
    if (!this.isActive(here.i, here.j) && !onOpenLand) return null;
    let nx = 0, nz = 0;
    const probe = (x: number, z: number, axis: 'x' | 'z', sign: 1 | -1): void => {
      const at = tileOf(x, z);
      if (this.isActive(at.i, at.j) || (onOpenLand && tileKind(at.i, at.j) === 'open') || this.opening?.(x, z)) return;
      this.touch(at.i, at.j);
      if (axis === 'x') { pos.x = (here.i + sign * 0.5) * TILE_WIDTH_M - sign * radius; nx -= sign; }
      else { pos.y = (here.j + sign * 0.5) * TILE_DEPTH_M - sign * radius; nz -= sign; }
    };
    if (tileOf(pos.x - radius, pos.y).i !== here.i) probe(pos.x - radius, pos.y, 'x', -1);
    if (tileOf(pos.x + radius, pos.y).i !== here.i) probe(pos.x + radius, pos.y, 'x', 1);
    if (tileOf(pos.x, pos.y - radius).j !== here.j) probe(pos.x, pos.y - radius, 'z', -1);
    if (tileOf(pos.x, pos.y + radius).j !== here.j) probe(pos.x, pos.y + radius, 'z', 1);
    if (nx || nz) return { nx, nz };
    const sx = tileOf(pos.x - radius, pos.y).i !== here.i ? -1 : tileOf(pos.x + radius, pos.y).i !== here.i ? 1 : 0;
    const sz = tileOf(pos.x, pos.y - radius).j !== here.j ? -1 : tileOf(pos.x, pos.y + radius).j !== here.j ? 1 : 0;
    if (!sx || !sz) return null;
    const corner = tileOf(pos.x + sx * radius, pos.y + sz * radius);
    if (this.isActive(corner.i, corner.j) || (onOpenLand && tileKind(corner.i, corner.j) === 'open') || this.opening?.(pos.x + sx * radius, pos.y + sz * radius)) return null;
    this.touch(corner.i, corner.j);
    const ex = (here.i + sx * 0.5) * TILE_WIDTH_M - sx * radius, ez = (here.j + sz * 0.5) * TILE_DEPTH_M - sz * radius;
    if (Math.abs(pos.x - ex) <= Math.abs(pos.y - ez)) {
      pos.x = ex;
      return { nx: -sx, nz: 0 };
    }
    pos.y = ez;
    return { nx: 0, nz: -sz };
  }

  dispose(): void {
    this.stream.dispose();
  }

  private touch(i: number, j: number): void {
    if (tileKind(i, j) !== 'street-city') return;
    const key = tileKeyOf(i, j);
    if (this.pendingHits.has(key)) return;
    this.pendingHits.add(key);
    this.stream.noteFailure();
    console.warn(`Street stream: the player reached tile ${key} before it was drivable`);
  }

  private activate(budgetMs: number, x = 0, z = 0): void {
    const until = performance.now() + budgetMs;
    do {
      if (!this.running) {
        const place = this.placeJobs.shift();
        if (place) this.running = { key: place.key, removing: false, place: true, steps: place.lanes ? this.atlas.add(place.key, place.lanes) : this.atlas.remove(place.key) };
      }
      if (!this.running) {
        const removal = this.removals.shift();
        const built = removal === undefined ? this.nearestBuilt(x, z) : undefined;
        if (removal === undefined && !built) {
          while (performance.now() < until && warmAdoptedNatives());
          return;
        }
        const key = removal ?? tileKeyOf(built!.city.i, built!.city.j);
        this.running = { key, removing: removal !== undefined, steps: removal === undefined ? this.build(built!, key) : this.unbuild(key) };
        if (built && built.city.i === 0 && built.city.j === 0) this.home = built.city;
      }
      const step = this.running.steps.next();
      if (!step.done) continue;
      if (!this.running.removing && !this.running.place) this.finish(this.running.key);
      this.running = null;
    } while (performance.now() < until);
  }

  private refreshWanted(x: number, z: number): void {
    if (!this.travel) {
      this.wanted = null;
      this.wantedFor = '';
      return;
    }
    const ax = x + this.heading.x * LOOK_AHEAD_M, az = z + this.heading.z * LOOK_AHEAD_M;
    const cell = (px: number, pz: number): string => `${Math.round(px / CONFIG.CHUNK)},${Math.round(pz / CONFIG.CHUNK)}`;
    const key = `${cell(x, z)}|${cell(ax, az)}`;
    if (key === this.wantedFor) return;
    this.wantedFor = key;
    this.wanted = new Set([...this.source.tilesNeededBy(x, z), ...this.source.tilesNeededBy(ax, az)]);
  }

  private unready(x: number, z: number): boolean {
    const { i, j } = tileOf(x, z);
    if (tileKind(i, j) !== 'street-city') return false;
    return !this.isActive(i, j) || !this.source.cells.has(`${Math.round(x / CONFIG.CHUNK)},${Math.round(z / CONFIG.CHUNK)}`);
  }

  private nearestBuilt(x: number, z: number): Built | undefined {
    let best = -1, bestRank = Infinity, bestD = Infinity;
    this.queue.forEach(({ city }, at) => {
      const rank = this.wanted?.has(tileKeyOf(city.i, city.j)) ? 0 : 1;
      const d = Math.hypot(city.i * TILE_WIDTH_M - x, city.j * TILE_DEPTH_M - z);
      if (rank > bestRank || (rank === bestRank && d >= bestD)) return;
      best = at; bestRank = rank; bestD = d;
    });
    return best < 0 ? undefined : this.queue.splice(best, 1)[0];
  }

  private *build({ city, lanes }: Built, key: string): Generator<void, void, void> {
    if (lanes && city.i === 0 && city.j === -CITY_TILE_RADIUS) this.exit = lanes;
    if (lanes) this.refineServices(city.network, lanes, city.i, city.j, city.flyover);
    yield* this.source.addTile(city);
    const physical = this.source.physicalOf(key);
    if (!physical) return;
    this.ground.add(key, yield* StreetGround.build(physical.extent, physical.surfaces));
    this.tiles.set(key, { key, extent: physical.extent, surfaces: physical.surfaces, buildings: city.parcels.placements });
    if (!lanes) return;
    yield* this.atlas.add(key, lanes);
    const slab = this.atlas.slabs.find(candidate => candidate.key === key);
    if (!slab) return;
    yield;
    const started = performance.now();
    const signals = new StreetSignals(lanes.graph, withSeam(city.network, city));
    this.atlas.record('signals', started);
    yield* this.signals.add(slab, signals);
  }

  private *unbuild(key: string): Generator<void, void, void> {
    yield* this.source.removeTileSteps(key);
    const slab = this.atlas.slabs.find(candidate => candidate.key === key);
    if (slab) this.signals.remove(slab);
    this.tiles.delete(key);
    yield* this.atlas.remove(key);
  }

  private refineServices(network: StreetNetwork, lanes: StreetTileLanes, i: number, j: number, flyover?: StreetFlyover): void {
    const own = this.services.filter(spot => !this.refined.has(spot) && tileOf(spot.x, spot.z).i === i && tileOf(spot.x, spot.z).j === j);
    if (!own.length) return;
    const graph: StreetLaneGraph = { ...lanes.graph, paths: lanes.graph.paths.filter(path => !(lanes.flags[path.id]! & GHOST)) };
    for (const spot of own) {
      const found = refineStreetService(network, graph, spot.x, spot.z, flyover);
      const from = { x: spot.x, z: spot.z };
      if (found) Object.assign(spot, found);
      this.refined.add(spot);
      this.source.placeServices([spot]);
      if (!found) continue;
      this.moved.update(n => n + 1);
      this.onServiceMoved?.(from, spot);
    }
  }

  private finish(key: string): void {
    if (!this.source.hasTile(key)) return;
    this.active.add(key);
    this.pendingHits.delete(key);
  }

  private drop(key: string): void {
    const at = this.queue.findIndex(({ city }) => tileKeyOf(city.i, city.j) === key);
    if (at >= 0) this.queue.splice(at, 1);
    if (this.running?.key === key && !this.running.removing && !this.running.place) {
      this.running.steps.return(undefined);
      this.running = null;
    }
    this.active.delete(key);
    this.tiles.delete(key);
    this.ground.remove(key);
    this.removals.push(key);
  }

  private worldFrom(home: StreetTileCity): StreetWorld {
    const spawn = streetSpawn(home.network);
    const [house] = streetServices(home.network, this.atlas, spawn);
    this.source.placeServices([house!]);
    this.refined.add(house!);
    this.services.unshift(house!);
    const { minX, maxX, minZ, maxZ } = cityBoundsM();
    return { seed: this.seed, river: true, source: this.source, spawn, extent: { minX, maxX, minZ, maxZ }, ground: this.ground, lanes: this.atlas,
      signals: this.signals, services: this.services, buildings: home.parcels.placements, centralOffice: null, commercialReworks: [], tiles: this.tiles,
      servicesMoved: this.moved.asReadonly() };
  }
}

function withSeam(network: StreetNetwork, city: StreetTileCity): StreetNetwork {
  const have = new Set(network.nodes.map(node => node.id));
  return { ...network, nodes: [...network.nodes, ...city.seam.nodes.filter(node => !have.has(node.id))], edges: [...network.edges, ...city.seam.edges] };
}

function gridSpots(): StreetServiceSpot[] {
  const { minX, maxX, minZ, maxZ } = cityBoundsM();
  const spots: StreetServiceSpot[] = [];
  for (let cy = Math.ceil(minZ / CONFIG.CHUNK); cy <= Math.floor(maxZ / CONFIG.CHUNK); cy++) {
    for (let cx = Math.ceil(minX / CONFIG.CHUNK); cx <= Math.floor(maxX / CONFIG.CHUNK); cx++) {
      const type = gridServiceAt(cx, cy, 0, 0);
      if (type) spots.push({ type, x: cx * CONFIG.CHUNK, z: cy * CONFIG.CHUNK, yaw: 0, chunk: { cx, cy } });
    }
  }
  return spots;
}
