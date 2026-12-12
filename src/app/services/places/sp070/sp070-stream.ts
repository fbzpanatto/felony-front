import * as THREE from 'three';
import { TILE_DEPTH_M, TILE_WIDTH_M } from '../../../models/world-descriptor';
import { markStaticShadowDirty, STATIC_SHADOW } from '../../graphics/shadow-cache';
import type { RealRoad } from '../real-road/real-road';
import { disposeRoadTile, roadTileSteps } from '../real-road/road-mesh';
import { loadSp070, type Sp070Pack } from './sp070-pack';
import { assembleSp070, buildCarriageway, HALF_TILE_D, HALF_TILE_W, SP070_LABEL, type Sp070Road } from './sp070-road';

const LOAD_Z = -900;
const KEEP_TILES = 1;
const EVICT_TILES = 2;
const LOOK_AHEAD_M = 400;
const MIN_HEADING_STEP_M = 0.5;
const BARRIER_HEIGHT_M = 1;
const BARRIER_DEPTH_M = 0.6;
const BUILD_BUDGET_MS = 6;

type Phase = 'idle' | 'loading' | 'pack' | 'building' | 'ready' | 'failed';

const barrierGeometry = new THREE.BoxGeometry(1, 1, 1);
const barrierMaterial = new THREE.MeshStandardMaterial({ color: 0x868783, roughness: 1 });

const halfKey = (ix: number, iz: number): string => ix + ',' + iz;

/** Streams the SP-070 highway into the open world: the pack loads once near the north exit, meshes stream per half tile. */
export class Sp070Stream {
  private readonly root = new THREE.Group();
  private readonly tiles = new Map<string, THREE.Group>();
  private phase: Phase = 'idle';
  private pack: Sp070Pack | null = null;
  private job: Generator<void, void, void> | null = null;
  private west: RealRoad | null = null;
  private tileJob: { readonly key: string; readonly steps: Generator<void, THREE.Group, void> } | null = null;
  private road: Sp070Road | null = null;
  private last: { x: number; z: number } | null = null;
  private heading = { x: 0, z: 0 };
  private started = 0;

  constructor(scene: THREE.Scene, private readonly materials: Record<string, THREE.Material>, private readonly exitX: number) {
    this.root.userData[STATIC_SHADOW] = true;
    scene.add(this.root);
  }

  get place(): Sp070Road | null { return this.road; }

  readonly exitGap = (x: number, z: number): boolean => this.road?.exitGap(x, z) ?? false;

  covered = (i: number, j: number): boolean =>
    [2 * i - 1, 2 * i].every(ix => [2 * j - 1, 2 * j].every(iz => this.tiles.has(halfKey(ix, iz))));

  /** Returns true when the set of built half tiles changed. */
  update(px: number, pz: number): boolean {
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

  private advance(pz: number): void {
    if (this.phase === 'idle' && pz < LOAD_Z) {
      this.phase = 'loading';
      this.started = performance.now();
      loadSp070().then(pack => {
        this.pack = pack;
        this.phase = 'pack';
      }).catch((error: unknown) => {
        console.warn('SP-070 pack failed to load', error);
        this.phase = 'failed';
      });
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
        this.root.add(step.value);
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
    this.west = west;
    const east = yield* buildCarriageway(pack, 'e', this.exitX, (x, z) => west.terrainHeight(x, z));
    this.road = yield* assembleSp070(pack, east, west, this.exitX);
    this.addEndBarriers(this.road);
    this.phase = 'ready';
    console.info(`SP-070: ready ${Math.round(performance.now() - this.started)} ms after the first request`);
  }

  private addEndBarriers(road: Sp070Road): void {
    for (const cap of road.endCaps) {
      const barrier = new THREE.Mesh(barrierGeometry, barrierMaterial);
      barrier.position.set(cap.x, cap.y + BARRIER_HEIGHT_M / 2, cap.z);
      barrier.scale.set(cap.width, BARRIER_HEIGHT_M, BARRIER_DEPTH_M);
      barrier.rotation.y = cap.yaw;
      barrier.receiveShadow = true;
      this.root.add(barrier);
    }
    markStaticShadowDirty();
  }

  private stream(px: number, pz: number): boolean {
    const here = { i: Math.round(px / TILE_WIDTH_M), j: Math.round(pz / TILE_DEPTH_M) };
    const evicted = this.evict(here.i, here.j);
    const built = this.buildNearest(px, pz, here);
    if (evicted || built) markStaticShadowDirty();
    return evicted || built;
  }

  private evict(i: number, j: number): boolean {
    let removed = false;
    for (const [key, tile] of this.tiles) {
      if (!this.outOfRange(key, i, j)) continue;
      this.tiles.delete(key);
      this.root.remove(tile);
      disposeRoadTile(tile);
      removed = true;
    }
    return removed;
  }

  private buildNearest(px: number, pz: number, here: { i: number; j: number }): boolean {
    if (this.tileJob) return this.pumpTile(here);
    const road = this.road!, pack = this.pack!;
    const ahead = { i: Math.round((px + this.heading.x * LOOK_AHEAD_M) / TILE_WIDTH_M), j: Math.round((pz + this.heading.z * LOOK_AHEAD_M) / TILE_DEPTH_M) };
    const wanted = [ahead];
    for (let dj = -KEEP_TILES; dj <= KEEP_TILES; dj++) for (let di = -KEEP_TILES; di <= KEEP_TILES; di++) wanted.push({ i: here.i + di, j: here.j + dj });
    let best: { ix: number; iz: number; distance: number } | null = null;
    for (const { i, j } of wanted) {
      if (!pack.hasTile(i, j)) continue;
      for (const ix of [2 * i - 1, 2 * i]) for (const iz of [2 * j - 1, 2 * j]) {
        if (this.tiles.has(halfKey(ix, iz))) continue;
        const distance = Math.hypot((ix + 0.5) * HALF_TILE_W - px, (iz + 0.5) * HALF_TILE_D - pz);
        if (!best || distance < best.distance) best = { ix, iz, distance };
      }
    }
    if (!best) return false;
    const key = halfKey(best.ix, best.iz);
    const rect = { ix: best.ix, iz: best.iz, sizeX: HALF_TILE_W, sizeZ: HALF_TILE_D };
    this.tileJob = { key, steps: roadTileSteps(road.pair, rect, key, road.chunks, this.materials, SP070_LABEL) };
    return this.pumpTile(here);
  }
}
