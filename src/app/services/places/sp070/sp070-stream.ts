import { drain, pauseBuild } from '../../city/street-pacer';
import { SAO_PAULO_PORTAL } from '../sao-paulo/sao-paulo-portal';
import { loadGuardPost, type GuardPost } from '../real-road/guard-post';
import { mountainAssets, type ForestAssets } from '../campos-town/forest-assets';
import * as THREE from 'three';
import { CAMPOS_TOP, TILE_DEPTH_M, TILE_WIDTH_M } from '../../../models/world-descriptor';
import { markStaticShadowDirty, STATIC_SHADOW } from '../../graphics/shadow-cache';
import { registerHighwaySky } from '../../graphics/highway-sky';
import { mountStaticTile, refreshTileViews } from '../../graphics/chunk-view-cull';
import { shadersReady } from '../../graphics/tile-shaders';
import { illustrateSite } from './sp070-site-art';
import type { Buckets } from '../../city/buckets';
import type { Chunk } from '../../city/chunk-mesh';
import type { StreetTileLanes } from '../../traffic/street/lane-graph';
import { disposeRoadTile, roadTileSteps } from '../real-road/road-mesh';
import { sp070LanesSteps, type Sp070Lanes, type Sp070Port } from './sp070-lanes';
import { sp070DevSpot, type Sp070DevSpotKind } from './sp070-dev-spots';
import { loadCorridor } from '../taubate/corridor';
import { type Sp070Pack } from './sp070-pack';
import { assembleSp070, buildCarriageway, HALF_TILE_D, HALF_TILE_W, SP070_LABEL, type Sp070Road } from './sp070-road';
import type { Sp070Obb, Sp070Sites } from './sp070-sites';
import { drawStation, drawTollPlaza, padMesh, sitePlacement, TollArms, tollSign, uturnMesh, type SitePlacement } from './sp070-sites-mesh';

const SERRA_HALF_TILE = -144;
const LOAD_Z = -900;
// Campos renders the summit, but its map and traffic need the corridor lanes before the city exit.
const DESCENT_LOAD_Z = CAMPOS_TOP.z - 5 * TILE_DEPTH_M;
const KEEP_TILES = 1;
const EVICT_TILES = 2;
const LOOK_AHEAD_M = 400;
const MIN_HEADING_STEP_M = 0.5;
const BUILD_BUDGET_MS = 6;
const SITE_RANGE_M = 700;

type Phase = 'idle' | 'loading' | 'pack' | 'building' | 'ready' | 'failed';

const halfKey = (ix: number, iz: number): string => ix + ',' + iz;

export interface Sp070LaneHost {
  ports(): readonly Sp070Port[] | null;
  pumpLanes?(): boolean;
  add(key: string, lanes: StreetTileLanes): void;
  drop(key: string): void;
  site?(draw: (bk: Buckets) => void, at: SitePlacement): Generator<void, Chunk, void>;
}

function runFor<T>(steps: Generator<void, T, void>): { readonly value: T } | null {
  const until = performance.now() + BUILD_BUDGET_MS;
  do {
    const step = steps.next();
    if (step.done) return { value: step.value };
  } while (performance.now() < until);
  return null;
}

/** Streams the SP-070 highway into the open world: the pack loads once near the north exit, meshes stream per half tile. */
export class Sp070Stream {
  private readonly root = new THREE.Group();
  private releaseSky?: () => void;
  private readonly tiles = new Map<string, THREE.Group>();
  private phase: Phase = 'idle';
  private pack: Sp070Pack | null = null;
  private job: Generator<void, void, void> | null = null;
  private guardPost?: GuardPost;
  private forest?: ForestAssets | null;
  private tileJob: { readonly key: string; readonly steps: Generator<void, THREE.Group, void> } | null = null;
  private road: Sp070Road | null = null;
  private last: { x: number; z: number } | null = null;
  private heading = { x: 0, z: 0 };
  private started = 0;
  private lanes: Sp070Lanes | null = null;
  private layoutJob: Generator<void, Sp070Lanes, void> | null = null;
  private laneJob: { readonly key: string; readonly steps: Generator<void, StreetTileLanes | null, void> } | null = null;
  private readonly laneTiles = new Set<string>();
  private lanesFailed = false;
  private readonly exitPoint: { readonly x: number; readonly z: number };
  private laneQueue: (readonly [number, number])[] = [];
  private siteJob?: { id: string; steps: Generator<void, void, void> };
  private readonly mounted = new Set<string>();
  private readonly siteChunks: Chunk[] = [];
  private readonly siteObjects: THREE.Object3D[] = [];
  private readonly arms = new Map<string, TollArms>();
  private night = false;
  private near = false;
  private readonly rush = () => this.preparing || this.near;
  private preparing = false;

  constructor(private readonly scene: THREE.Scene, private readonly materials: Record<string, THREE.Material>, private readonly exitX: number, private readonly host?: Sp070LaneHost) {
    this.exitPoint = Object.freeze({ x: SAO_PAULO_PORTAL.out.x, z: SAO_PAULO_PORTAL.out.z });
    this.root.userData[STATIC_SHADOW] = true;
    scene.add(this.root);
  }

  get place(): Sp070Road | null { return this.road; }

  get sites(): Sp070Sites | null { return this.road?.sites ?? null; }

  tollArms(plazaId: string): TollArms | undefined { return this.arms.get(plazaId); }

  setNight(isNight: boolean): void {
    this.night = isNight;
    for (const chunk of this.siteChunks) for (const mesh of chunk.nightMeshes) mesh.visible = isNight;
  }

  get exitMarker(): { readonly x: number; readonly z: number } | null { return this.phase === 'failed' ? null : this.exitPoint; }

  covered = (i: number, j: number): boolean =>
    [2 * i - 1, 2 * i].every(ix => [2 * j - 1, 2 * j].every(iz => this.tiles.has(halfKey(ix, iz))));

  /** Returns true when the set of built half tiles changed. */
  update(px: number, pz: number): boolean {
    if (this.preparing) return false;
    this.trackHeading(px, pz);
    if (this.phase === 'ready') return this.stream(px, pz);
    this.advance(pz);
    return false;
  }

  private trackHeading(px: number, pz: number): void {
    const step = this.last ? Math.hypot(px - this.last.x, pz - this.last.z) : 0;
    if (this.last && step >= MIN_HEADING_STEP_M) this.heading = { x: (px - this.last.x) / step, z: (pz - this.last.z) / step };
    if (!this.last || step >= MIN_HEADING_STEP_M) this.last = { x: px, z: pz };
  }

  get failed(): boolean { return this.phase === 'failed'; }

  request(): void {
    if (this.phase === 'idle') this.load();
  }

  async prepare(kind: Sp070DevSpotKind): Promise<Sp070Road | null> {
    if (this.preparing || this.failed) return null;
    this.preparing = true;
    const pause = () => new Promise<void>(resolve => setTimeout(resolve, 0));
    try {
      this.request();
      while (!this.road && !this.failed) {
        this.advance(LOAD_Z);
        if (this.phase === 'building') await pauseBuild();
        else await pause();
      }
      if (!this.road || this.failed) return null;
      const { x,z } = sp070DevSpot(this.road,kind);
      const here = { i: Math.round(x/TILE_WIDTH_M), j: Math.round(z/TILE_DEPTH_M) };
      const ready = () => {
        for (const dx of [-120,120]) for (const dz of [-120,120]) {
          const i = Math.round((x+dx)/TILE_WIDTH_M), j = Math.round((z+dz)/TILE_DEPTH_M);
          if (this.pack!.hasTile(i,j) && !this.covered(i,j)) return false;
        }
        return true;
      };
      this.heading = { x: 0, z: 0 };
      this.last = { x,z };
      while (!this.failed && !ready()) {
        this.buildNearest(x,z,here);
        if (this.tileJob) await pauseBuild();
        else await pause();
      }
      if (this.failed) return null;
      // A direct start skips the normal approach that loads the lane atlas.
      while (this.streamLanes(x, z)) {
        this.host?.pumpLanes?.();
        await pause();
      }
      if (this.lanesFailed) return null;
      while (this.host?.pumpLanes?.()) await pause();
      while (this.mountSites(x,z)) {
        await pauseBuild();
        if (!this.siteJob) return null;
      }
      markStaticShadowDirty();
      return this.road;
    } finally {
      this.preparing = false;
    }
  }

  private load(): void {
    this.phase = 'loading';
    void mountainAssets().then(assets => { this.forest = assets; });
    this.started = performance.now();
    Promise.all([loadCorridor(), loadGuardPost()]).then(([pack, post]) => {
      this.guardPost = post;
      this.pack = pack;
      this.phase = 'pack';
    }).catch((error: unknown) => {
      console.warn('SP-070 pack failed to load', error);
      this.phase = 'failed';
    });
  }

  private advance(pz: number): void {
    if (this.phase === 'idle' && pz < LOAD_Z && pz >= DESCENT_LOAD_Z) {
      this.load();
      return;
    }
    if (this.phase === 'pack') {
      this.job = this.construct();
      this.phase = 'building';
    }
    if (this.phase === 'building') this.pump();
  }

  private pump(): void {
    const until = performance.now() + BUILD_BUDGET_MS;
    try {
      do {
        if (!this.job!.next().done) continue;
        this.job = null;
        return;
      } while (performance.now() < until);
    } catch (error: unknown) {
      console.warn('SP-070 build failed', error);
      this.job = null;
      this.phase = 'failed';
    }
  }

  private pumpTile(here: { i: number; j: number }): boolean {
    const job = this.tileJob!;
    if (this.outOfRange(job.key, here.i, here.j)) {
      this.tileJob = null;
      return false;
    }
    const until = performance.now() + BUILD_BUDGET_MS;
    try {
      do {
        const step = job.steps.next();
        if (!step.done) continue;
        this.tileJob = null;
        this.tiles.set(job.key, step.value);
        mountStaticTile(this.scene, step.value);
        return true;
      } while (performance.now() < until);
    } catch (error: unknown) {
      console.warn('SP-070 tile build failed', job.key, error);
      this.tileJob = null;
      this.phase = 'failed';
    }
    return false;
  }

  private outOfRange(key: string, i: number, j: number): boolean {
    const [ix, iz] = key.split(',').map(Number) as [number, number];
    const ti = Math.round((ix + 0.5) * HALF_TILE_W / TILE_WIDTH_M), tj = Math.round((iz + 0.5) * HALF_TILE_D / TILE_DEPTH_M);
    return Math.max(Math.abs(ti - i), Math.abs(tj - j)) > EVICT_TILES;
  }

  private *construct(): Generator<void, void, void> {
    const pack = this.pack!;
    const west = yield* buildCarriageway(pack, 'w', this.exitX, pack.heightAt);
    const east = yield* buildCarriageway(pack, 'e', this.exitX, (x, z) => west.terrainHeight(x, z));
    this.road = yield* assembleSp070(pack, east, west, this.exitX);
    this.releaseSky = registerHighwaySky(this.scene, SAO_PAULO_PORTAL.out, east.sections, west.sections);
    this.addUTurn(this.road);
    this.phase = 'ready';
    console.info(`SP-070: ready ${Math.round(performance.now() - this.started)} ms after the first request`);
  }

  private addUTurn(road: Sp070Road): void {
    for (const turn of [road.uturn,road.reverseTurn]) {
      if (!turn) continue;
      const bulb = uturnMesh(turn);
      if (road.reverseTurn) bulb.position.y = .012;
      this.siteObjects.push(bulb);
      this.root.add(bulb);
    }
    refreshTileViews(this.root);
    markStaticShadowDirty();
  }

  private stream(px: number, pz: number): boolean {
    const here = { i: Math.round(px / TILE_WIDTH_M), j: Math.round(pz / TILE_DEPTH_M) };
    const evicted = this.evict(here.i, here.j);
    const built = this.buildNearest(px, pz, here);
    if (!built && !this.tileJob) this.streamLanes(px, pz);
    this.mountSites(px, pz);
    if (evicted || built) markStaticShadowDirty();
    return evicted || built;
  }

  private evict(i: number, j: number): boolean {
    let removed = false;
    for (const [key, tile] of this.tiles) {
      if (!this.outOfRange(key, i, j)) continue;
      this.tiles.delete(key);
      tile.removeFromParent();
      disposeRoadTile(tile);
      removed = true;
    }
    return removed;
  }

  private wanted(px: number, pz: number, here: { i: number; j: number }): { i: number; j: number }[] {
    const ahead = { i: Math.round((px + this.heading.x * LOOK_AHEAD_M) / TILE_WIDTH_M), j: Math.round((pz + this.heading.z * LOOK_AHEAD_M) / TILE_DEPTH_M) };
    const wanted = [ahead];
    for (let dj = -KEEP_TILES; dj <= KEEP_TILES; dj++) for (let di = -KEEP_TILES; di <= KEEP_TILES; di++) wanted.push({ i: here.i + di, j: here.j + dj });
    return wanted;
  }

  private streamLanes(px: number, pz: number): boolean {
    const host = this.host;
    if (!host || this.lanesFailed) return false;
    try {
      return this.lanes ? this.buildNearestLanes(host, px, pz) : this.buildLayout(host);
    } catch (error: unknown) {
      console.warn('SP-070 lanes failed', error);
      this.lanesFailed = true;
      this.laneJob = null;
      return false;
    }
  }

  private *attach(chunk: Chunk): Generator<void, void, void> {
    illustrateSite(chunk.group, this.materials['solid']);
    yield* shadersReady(this.scene, chunk.group, this.rush);
    this.root.add(chunk.group);
    chunk.group.matrixWorldNeedsUpdate = true;
    for (const mesh of chunk.nightMeshes) mesh.visible = this.night;
    this.siteChunks.push(chunk);
  }

  private mountSites(px: number, pz: number): boolean {
    const host = this.host, road = this.road;
    if (!host?.site || !road) return false;
    const { plazas, station } = road.sites;
    const target = [...plazas.map(plaza => ({ id: plaza.id, x: plaza.x, z: plaza.z })), { id: 'sp070-station', x: station.x, z: station.z }]
      .find(site => !this.mounted.has(site.id) && Math.hypot(site.x - px, site.z - pz) < SITE_RANGE_M);
    if (this.siteJob && this.siteJob.id !== target?.id) {
      this.siteJob.steps.return();
      this.siteJob = undefined;
    }
    if (!target) return false;
    try {
      if (!this.siteJob) {
        const plaza = plazas.find(candidate => candidate.id === target.id);
        const steps = plaza ? this.mountPlaza(host.site, plaza, road) : this.mountStation(host.site, road);
        this.siteJob = { id: target.id, steps };
      }
      this.near = !this.preparing && Math.hypot(target.x - px, target.z - pz) < LOOK_AHEAD_M;
      if (this.near) drain(this.siteJob.steps);
      else if (!this.siteJob.steps.next().done) return true;
    } catch (error: unknown) {
      console.warn('SP-070 site failed', target.id, error);
    }
    this.siteJob = undefined;
    this.mounted.add(target.id);
    refreshTileViews(this.root);
    markStaticShadowDirty();
    return false;
  }

  private *mountPlaza(site: NonNullable<Sp070LaneHost['site']>, plaza: Sp070Sites['plazas'][number], road: Sp070Road): Generator<void, void, void> {
    const approach = road.frames[plaza.c].road;
    const at = sitePlacement(plaza, approach);
    const steps = site(bk => drawTollPlaza(bk, plaza), at);
    yield;
    yield* this.attach(yield* steps);
    const arms = new TollArms(plaza, at), sign = tollSign(plaza, approach);
    illustrateSite(arms.mesh, this.materials['solid']);
    illustrateSite(sign, this.materials['solid']);
    yield* shadersReady(this.scene, new THREE.Group().add(arms.mesh, sign), this.rush);
    this.arms.set(plaza.id, arms);
    this.siteObjects.push(arms.mesh, sign);
    this.root.add(arms.mesh, sign);
  }

  private *mountStation(site: NonNullable<Sp070LaneHost['site']>, road: Sp070Road): Generator<void, void, void> {
    const { station } = road.sites;
    let boxes: Sp070Obb[] = [];
    const steps = site(bk => { boxes = drawStation(bk, station); }, sitePlacement(station, road.frames.e.road));
    yield;
    yield* this.attach(yield* steps);
    road.sites.addBoxes(boxes);
    const pad = padMesh(road.frames.e.road, road.sites);
    yield* shadersReady(this.scene, pad, this.rush);
    this.siteObjects.push(pad);
    this.root.add(pad);
  }

  dispose(): void {
    this.siteJob?.steps.return();
    this.siteJob = undefined;
    this.releaseSky?.();
    for (const chunk of this.siteChunks) {
      for (const geometry of chunk.ownedGeos) geometry.dispose();
      for (const batch of chunk.ownedBatches) batch.dispose();
    }
    this.siteChunks.length = 0;
    for (const object of this.siteObjects) {
      if (object instanceof THREE.InstancedMesh) object.dispose();
      else if (object instanceof THREE.Mesh) object.geometry.dispose();
    }
    this.siteObjects.length = 0;
    for (const key of this.laneTiles) this.host?.drop(key);
    this.laneTiles.clear();
    this.laneJob = null;
    for (const tile of this.tiles.values()) {
      tile.removeFromParent();
      disposeRoadTile(tile);
    }
    this.tiles.clear();
    this.root.removeFromParent();
  }

  private buildLayout(host: Sp070LaneHost): boolean {
    if (!this.layoutJob) {
      const ports = host.ports();
      if (!ports) return false;
      this.layoutJob = sp070LanesSteps(this.road!, ports);
    }
    const done = runFor(this.layoutJob);
    if (done) {
      this.lanes = done.value;
      this.laneQueue = [...done.value.tiles()];
    }
    return true;
  }

  private buildNearestLanes(host: Sp070LaneHost, px: number, pz: number): boolean {
    if (!this.laneJob) {
      let best = -1, nearest = Infinity;
      this.laneQueue.forEach(([i, j], at) => {
        const distance = Math.hypot(i * TILE_WIDTH_M - px, j * TILE_DEPTH_M - pz);
        if (distance < nearest) { best = at; nearest = distance; }
      });
      if (best < 0) return false;
      const [i, j] = this.laneQueue.splice(best, 1)[0]!;
      this.laneJob = { key: halfKey(i, j), steps: this.lanes!.tile(i, j) };
    }
    const done = runFor(this.laneJob.steps);
    if (!done) return true;
    const { key } = this.laneJob;
    this.laneJob = null;
    this.laneTiles.add(key);
    if (done.value) host.add(key, done.value);
    return true;
  }

  private buildNearest(px: number, pz: number, here: { i: number; j: number }): boolean {
    if (this.tileJob) return this.pumpTile(here);
    const road = this.road!;
    const wanted = this.wanted(px, pz, here);
    let best: { ix: number; iz: number; distance: number } | null = null;
    for (const { i, j } of wanted) {
      if (!road.hasTile(i, j)) continue;
      for (const ix of [2 * i - 1, 2 * i]) for (const iz of [2 * j - 1, 2 * j]) {
        if (this.tiles.has(halfKey(ix, iz))) continue;
        const distance = Math.hypot((ix + 0.5) * HALF_TILE_W - px, (iz + 0.5) * HALF_TILE_D - pz);
        if (!best || distance < best.distance) best = { ix, iz, distance };
      }
    }
    if (!best) return false;
    const key = halfKey(best.ix, best.iz);
    const rect = { ix: best.ix, iz: best.iz, sizeX: HALF_TILE_W, sizeZ: HALF_TILE_D };
    const serra = best.iz < SERRA_HALF_TILE;
    if (this.forest === undefined) return false;
    const forest = this.forest ? { assets: this.forest, origin: CAMPOS_TOP, highway: !serra } : undefined;
    this.tileJob = { key, steps: this.warmed(roadTileSteps(road.pair, rect, key, road.chunks, this.materials,
      serra ? 'SP-123' : SP070_LABEL, road.sites.skipEdge, forest, this.guardPost, serra ? forest?.origin : CAMPOS_TOP)) };
    return this.pumpTile(here);
  }

  private *warmed(steps: Generator<void, THREE.Group, void>): Generator<void, THREE.Group, void> {
    const tile = yield* steps;
    yield* shadersReady(this.scene, tile, () => this.preparing);
    return tile;
  }
}
