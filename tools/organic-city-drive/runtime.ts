import { Vector2 } from 'three';
import { CONFIG } from '../../src/app/models/constants';
import { DEFAULT_ORGANIC_DISTRICT_RECIPE, planOrganicDistrict } from '../../src/app/models/organic-district';
import { boundsFrom, districtCellAt, districtCellsFor, type DistrictBounds, type DistrictPoint } from '../../src/app/models/organic-district-geometry';
import { DENSE_ORGANIC_DISTRICT_PARCEL_RECIPE, planOrganicDistrictParcels } from '../../src/app/models/organic-district-parcels';
import { sampleOrganicDistrictSurface } from '../../src/app/models/organic-district-surfaces';
import { buildStreetCity } from '../../src/app/models/organic-street-city';
import { Sidewalks, WalkTile } from '../../src/app/services/pedestrians/sidewalks';
import { streetSidewalks } from '../../src/app/services/pedestrians/organic-sidewalks';
import { Ground } from '../../src/app/services/challenges/tyre-grip';
import type { Vehicle } from '../../src/app/models/vehicle';
import { CityService } from '../../src/app/services/city.service';
import { OrganicDistrictChunkSource } from '../../src/app/services/city/organic-district-chunks';
import { StreetCityChunkSource } from '../../src/app/services/city/organic-street-chunks';
import { measure, streetSpawn } from '../../src/app/services/city/street-world';
import { measureOrganicDistrictNative, orientNativeColliders, type OrientedSolid } from '../../src/app/services/city/organic-district-native';
import { DriveControls } from '../../src/app/services/game/drive-controls';
import type { GameStateService } from '../../src/app/services/game-state.service';
import type { GraphicsService } from '../../src/app/services/graphics.service';
import { sweepBox, sweepObb, type DrivePose as Pose } from './swept-box';

export type DriveWorld = 'organic' | 'street';
interface Options { readonly seed?: string; readonly signed?: boolean; readonly world?: DriveWorld }
type Collider = DistrictBounds | OrientedSolid;
type Source = OrganicDistrictChunkSource | StreetCityChunkSource;
interface Deps {
  readonly graphics: GraphicsService;
  readonly state: GameStateService;
  readonly createPlayer: () => Vehicle;
}
type Keys = Readonly<Record<string, boolean>>;
type Status = 'waiting' | 'ready' | 'blocked' | 'collision' | 'disposed';
const dt = CONFIG.FIXED_DT;
const SEAM_EPSILON = 1e-7;
const SLIDE_BACKOFF = 0.01;
const SLIDE_PASSES = 2;
const cellKey = ({ i, j }: { i: number; j: number }): string => `${i},${j}`;

function randomSeed(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}

function selectWorld(graphics: GraphicsService, options: Options) {
  return options.world === 'street' ? selectStreetWorld(graphics, options) : selectOrganicWorld(graphics, options);
}

function selectOrganicWorld(graphics: GraphicsService, { seed, signed }: Options) {
  const chosenSeed = seed ?? randomSeed();
  const district = planOrganicDistrict({
    ...DEFAULT_ORGANIC_DISTRICT_RECIPE, seed: chosenSeed,
    ...(signed && { region: { i: -2, j: 1 } }),
  });
  if (district.status !== 'planned') throw new Error(`Organic drive district: ${district.status}`);
  const parcels = planOrganicDistrictParcels(district, measureOrganicDistrictNative, DENSE_ORGANIC_DISTRICT_PARCEL_RECIPE);
  if (parcels.status !== 'planned') throw new Error(`Organic drive parcels: ${parcels.status}`);
  const source = new OrganicDistrictChunkSource(graphics, district, parcels);
  const colliders = new Map<string, Collider[]>();
  for (const { placement } of parcels.parcels) {
    const owner = cellKey(placement.owner);
    if (!source.inspect(placement.owner.i, placement.owner.j)?.ownedAssetIds.includes(placement.id)) {
      throw new Error('Organic drive collider has no parcel owner');
    }
    for (const bounds of placement.colliders) {
      for (const cell of districtCellsFor(bounds)) {
        const key = cellKey(cell);
        if (key !== owner && !source.ownerKeys(key).includes(owner)) {
          throw new Error('Organic drive collider exceeds its published owner coverage');
        }
        const list = colliders.get(key) ?? [];
        list.push(bounds);
        colliders.set(key, list);
      }
    }
  }
  const { point, tangent } = parcels.recovery;
  const spawn: Pose = { ...point, angle: Math.atan2(tangent.x, tangent.z) };
  const sidewalks = new Sidewalks(), tile = new WalkTile();
  for (const link of district.walkLinks) tile.add(link.points);
  for (const { placement } of parcels.parcels) {
    if (placement.use === 'retail' || placement.use === 'shop') tile.shops.push(placement.pose);
  }
  sidewalks.add(tile);
  return { kind: 'organic' as const, seed: chosenSeed, district, parcels, source, colliders, spawn, sidewalks };
}

function selectStreetWorld(graphics: GraphicsService, { seed }: Options) {
  const chosenSeed = seed ?? randomSeed();
  const city = buildStreetCity(chosenSeed, measure);
  if ('status' in city) throw new Error(`Street drive city ${chosenSeed}: ${city.reason}`);
  const source = new StreetCityChunkSource(graphics, city);
  const colliders = new Map<string, Collider[]>();
  for (const { id, use, seed: nativeSeed, xCm, zCm, yaw } of city.parcels.placements) {
    const pose = { x: xCm / 100, y: 0, z: zCm / 100, yaw };
    const owner = cellKey(districtCellAt(pose));
    const ownerCell = source.cells.get(owner);
    if (!ownerCell || !source.inspect(ownerCell.i, ownerCell.j)?.ownedAssetIds.includes(id)) {
      throw new Error('Street drive collider has no placement owner');
    }
    for (const solid of orientNativeColliders(measure(use, nativeSeed)!.colliders, pose)) {
      const c = Math.abs(Math.cos(solid.yaw)), s = Math.abs(Math.sin(solid.yaw));
      const ex = c * solid.hw + s * solid.hd, ez = s * solid.hw + c * solid.hd;
      const aabb = { minX: solid.x - ex, maxX: solid.x + ex, minZ: solid.z - ez, maxZ: solid.z + ez };
      for (const cell of districtCellsFor(aabb)) {
        const key = cellKey(cell);
        if (!source.cells.has(key)) continue;
        if (key !== owner && !source.ownerKeys(key).includes(owner)) {
          throw new Error('Street drive collider exceeds its published owner coverage');
        }
        const list = colliders.get(key) ?? [];
        list.push(solid);
        colliders.set(key, list);
      }
    }
  }
  return { kind: 'street' as const, seed: chosenSeed, city, source, colliders, spawn: streetSpawn(city.network),
    sidewalks: streetSidewalks(city, source.physical) };
}

export class OrganicDriveRuntime {
  private world: ReturnType<typeof selectWorld>;
  private readonly options: Options;
  private mountedCity: CityService;
  private actor!: Vehicle;
  private reach = 0;
  private generation = 1;
  private requestedRebuild: number;
  private streamedRebuild: number;
  private outcome: Status = 'waiting';
  private hasSpawned = false;
  private simulatedTicks = 0;
  private travel = 0;
  wallRetention = 1;
  onGrass = false;
  private accum = 0;
  private controls = new DriveControls();
  private readonly normal = new Vector2();

  constructor(private readonly deps: Deps, options: Options = {}) {
    this.options = Object.freeze({ ...options });
    this.world = selectWorld(deps.graphics, this.options);
    this.mountedCity = this.createCity();
    this.requestedRebuild = this.streamedRebuild = this.state.forceRebuild();
    this.replacePlayer();
  }

  get state(): GameStateService { return this.deps.state; }
  get seed(): string { return this.world.seed; }
  get spawnPose(): Pose { return this.world.spawn; }
  get sidewalks(): Sidewalks { return this.world.sidewalks; }
  get district() {
    if (this.world.kind === 'street') throw new Error('The street world has no organic district');
    return this.world.district;
  }
  get parcels() {
    if (this.world.kind === 'street') throw new Error('The street world has no organic parcels');
    return this.world.parcels;
  }
  get city(): CityService { return this.mountedCity; }
  get streetCity() {
    if (this.world.kind === 'organic') throw new Error('The organic world has no street city');
    return this.world.city;
  }
  get source(): Source { return this.world.source; }
  get player(): Vehicle { return this.actor; }
  get epoch(): number { return this.generation; }
  get status(): Status { return this.outcome; }
  get spawned(): boolean { return this.hasSpawned; }
  get ticks(): number { return this.simulatedTicks; }
  get distance(): number { return this.travel; }
  get footprintRadius(): number { return this.reach; }
  get visible(): boolean { return this.hasSpawned && this.readinessAt(this.pose()).ready; }

  private createCity(): CityService {
    const { graphics, state } = this.deps;
    const city = new CityService(graphics, state);
    city.initOrganicPreview(graphics.scene, this.source);
    return city;
  }

  private replacePlayer(): void {
    const { graphics, createPlayer } = this.deps;
    const player = createPlayer();
    if (player.type !== 'sedan' || player.role !== 'player' || player.trailer || player.isTrailer) {
      throw new Error('Organic drive requires a solo player sedan');
    }
    player.mesh?.removeFromParent();
    this.actor?.dispose(graphics.scene);
    const physical = this.source.physical;
    player.groundAt = (x, z) => {
      const surface = sampleOrganicDistrictSurface(physical, x, z);
      if (!surface) throw new Error('Organic tire probe outside the pinned district');
      return surface.y;
    };
    this.reach = Math.max(Math.hypot(player.halfLen, player.radius), player.groundProbeReach);
    this.actor = player;
    this.controls = new DriveControls();
    this.hasSpawned = false;
    this.outcome = 'waiting';
    this.accum = 0;
  }

  private pose(): Pose { return { x: this.player.pos.x, z: this.player.pos.y, angle: this.player.angle }; }

  surfaceAt(x: number, z: number) { return sampleOrganicDistrictSurface(this.source.physical, x, z); }

  readinessAt(point: DistrictPoint, padding = this.reach) {
    return this.checkBounds(boundsFrom(point, point, padding));
  }

  private checkBounds(bounds: DistrictBounds) {
    const { extent } = this.source.physical;
    if (!Object.values(bounds).every(Number.isFinite)) return { ready: false, missing: [], outside: true };
    const outside = bounds.minX < extent.minX || bounds.maxX > extent.maxX
      || bounds.minZ < extent.minZ || bounds.maxZ > extent.maxZ;
    const needed = new Set<string>();
    for (const cell of this.touchedCells(bounds)) needed.add(cellKey(cell));
    for (const key of needed) for (const owner of this.source.ownerKeys(key)) needed.add(owner);
    const missing: string[] = [];
    const current = this.deps.state.forceRebuild() === this.streamedRebuild;
    for (const key of needed) {
      const cell = this.source.cells.get(key);
      const group = this.city.chunks.get(key)?.group;
      if (!current || !cell || group?.parent !== this.deps.graphics.scene
        || group.userData['organic'] !== this.source.inspect(cell.i, cell.j)) missing.push(key);
    }
    return { ready: !outside && !missing.length, missing, outside };
  }

  private touchedCells(bounds: DistrictBounds) {
    const { extent } = this.source.physical;
    // Surface queries sample both sides of a seam when the footprint touches it.
    return districtCellsFor({
      minX: Math.max(extent.minX, bounds.minX - SEAM_EPSILON), maxX: Math.min(extent.maxX, bounds.maxX + SEAM_EPSILON),
      minZ: Math.max(extent.minZ, bounds.minZ - SEAM_EPSILON), maxZ: Math.min(extent.maxZ, bounds.maxZ + SEAM_EPSILON),
    });
  }

  private collisionAlong(from: Pose, to: Pose, bounds: DistrictBounds) {
    const colliders = new Set<Collider>();
    for (const cell of this.touchedCells(bounds)) {
      for (const collider of this.world.colliders.get(cellKey(cell)) ?? []) colliders.add(collider);
    }
    let first: ReturnType<typeof sweepBox> = null;
    for (const collider of colliders) {
      const hit = 'yaw' in collider
        ? sweepObb(from, to, collider, this.player.radius, this.player.halfLen)
        : sweepBox(from, to, collider, this.player.radius, this.player.halfLen);
      if (hit && (!first || hit.time < first.time)) first = hit;
    }
    return first;
  }

  private trySpawn(): boolean {
    const pose = this.world.spawn;
    const ready = this.readinessAt(pose);
    if (!ready.ready || !this.surfaceAt(pose.x, pose.z)?.isRoad
      || this.collisionAlong(pose, pose, boundsFrom(pose, pose, this.reach))) {
      this.outcome = ready.missing.length ? 'waiting' : 'blocked';
      return false;
    }
    const player = this.player;
    player.pos.set(pose.x, pose.z);
    player.angle = pose.angle;
    if (player.mesh) {
      player.mesh.position.set(pose.x, 0, pose.z);
      player.mesh.rotation.y = pose.angle;
      this.deps.graphics.scene.add(player.mesh);
    }
    this.hasSpawned = true;
    return true;
  }

  streamAt(point: DistrictPoint, expectedEpoch = this.epoch): void {
    if (!this.active(expectedEpoch)) return;
    this.city.update(point.x, point.z);
    this.streamedRebuild = this.state.forceRebuild();
  }

  private active(expectedEpoch: number): boolean {
    if (this.status === 'disposed') return false;
    this.observeRebuild();
    return expectedEpoch === this.epoch;
  }

  private observeRebuild(): void {
    const requested = this.state.forceRebuild();
    if (requested === this.requestedRebuild) return;
    this.requestedRebuild = requested;
    this.generation++;
    this.outcome = 'waiting';
    this.accum = 0;
  }

  update(elapsed: number, keys: Keys, expectedEpoch = this.epoch): void {
    if (!this.active(expectedEpoch) || !Number.isFinite(elapsed) || elapsed < 0) return;
    this.streamAt(this.spawned ? this.pose() : this.world.spawn, expectedEpoch);
    this.controls.read(elapsed, keys, false, this.state, this.player);
    this.accum += elapsed;
    let steps = 0;
    while (this.accum >= dt && steps < CONFIG.MAX_SUBSTEPS) {
      this.accum -= dt;
      if (!this.tick()) {
        this.accum = 0;
        return;
      }
      steps++;
    }
    if (steps === CONFIG.MAX_SUBSTEPS) this.accum %= dt;
  }

  resetPlayer(): void {
    this.city.tyres.street.forget(this.player);
    this.player.respawn();
  }

  step(keys: Keys, expectedEpoch = this.epoch): boolean {
    if (!this.active(expectedEpoch)) return false;
    this.controls.read(dt, keys, false, this.state, this.player);
    return this.tick();
  }

  private tick(): boolean {
    if (!this.spawned && !this.trySpawn()) return false;
    const player = this.player;
    if (!player.alive) {
      this.outcome = 'blocked';
      return false;
    }
    const from = this.pose();
    const speedMult = this.controls.speedMultiplier(player);
    // Physics blends each velocity axis between old speed and a target bounded by vmax, then adds damped push.
    const travel = dt * (Math.SQRT2 * Math.max(player.vel.length(), player.spec.maxSpeed * speedMult) + player.push.length());
    const support = this.surfaceAt(from.x, from.z);
    const current = this.readinessAt(from);
    const lookahead = this.readinessAt(from, this.reach + travel);
    if (!current.ready || lookahead.missing.length || !support || !Number.isFinite(travel) || !Number.isFinite(from.angle)) {
      this.outcome = current.missing.length || lookahead.missing.length ? 'waiting' : 'blocked';
      return false;
    }

    player.speedMult = speedMult;
    this.outcome = 'ready';
    const terrain = this.city.tyres.street.step(this.city, player, dt);
    this.wallRetention = 1;
    this.onGrass = terrain.road.wheels.some(w => w.point.finish === Ground.Grass);
    this.travel += player.step(dt, this.controls.input, support.isRoad, 0, {
      canMove: (x, z, angle) => this.applyMotion(from, { x, z, angle }),
      ...terrain,
    });
    this.city.tyres.street.settle(player, dt);
    this.controls.advanceBoost(dt, player);
    this.simulatedTicks++;
    return true;
  }

  private applyMotion(from: Pose, to: Pose): boolean {
    const player = this.player;
    const bounds = boundsFrom(from, to, this.reach);
    const ready = this.checkBounds(bounds);
    if (!ready.ready || !Number.isFinite(to.angle)) {
      this.outcome = ready.missing.length ? 'waiting' : 'blocked';
      player.speed = 0;
      player.vel.set(0, 0);
      player.push.set(0, 0);
      return false;
    }
    const contact = this.collisionAlong(from, to, bounds);
    if (contact) {
      this.outcome = 'collision';
      const before = player.groundSpeed();
      const impact = player.resolveWorldCollision(this.normal.set(contact.nx, contact.nz), dt, CONFIG.WALL_SLIDE ? CONFIG.WALL_SURFACES.solid : undefined);
      if (before > 0) this.wallRetention *= Math.min(1, player.groundSpeed() / before);
      if (impact > 38) {
        player.hp = 0;
        player.alive = false;
      } else if (impact > 2) player.damage(impact * CONFIG.WALL_DAMAGE);
      if (player.alive) this.slideAlong(from, to, contact);
      return false;
    }
    return true;
  }

  // canMove is a pure veto for the caller, so a slid pose is written to the player here and the move is vetoed.
  private slideAlong(from: Pose, to: Pose, contact: NonNullable<ReturnType<typeof sweepBox>>): void {
    const player = this.player;
    const offset = player.angle - from.angle;
    const lerp = (a: Pose, b: Pose, t: number): Pose => ({
      x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, angle: a.angle + (b.angle - a.angle) * t,
    });
    const backoff = (a: Pose, b: Pose, time: number): number => {
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      return length > SLIDE_BACKOFF ? Math.max(0, time - SLIDE_BACKOFF / length) : 0;
    };
    let pose = lerp(from, to, backoff(from, to, contact.time));
    let { nx, nz } = contact;
    for (let pass = 0; pass < SLIDE_PASSES; pass++) {
      const rx = to.x - pose.x, rz = to.z - pose.z;
      const into = Math.min(0, rx * nx + rz * nz);
      const target: Pose = { x: pose.x + rx - into * nx, z: pose.z + rz - into * nz, angle: to.angle + offset };
      const hit = this.collisionAlong(pose, target, boundsFrom(pose, target, this.reach));
      if (!hit) {
        pose = target;
        break;
      }
      pose = lerp(pose, target, backoff(pose, target, hit.time));
      ({ nx, nz } = hit);
    }
    player.pos.set(pose.x, pose.z);
    player.angle = pose.angle;
  }

  recover(): void {
    if (this.status === 'disposed') return;
    this.observeRebuild();
    this.generation++;
    this.replacePlayer();
  }

  rebuild(): void {
    if (this.status === 'disposed') return;
    this.state.forceRebuild.update(value => value + 1);
    this.observeRebuild();
  }

  restart(): void {
    if (this.status === 'disposed') return;
    const world = this.options.seed === undefined ? selectWorld(this.deps.graphics, this.options) : this.world;
    this.city.reset();
    if (world !== this.world) {
      this.world = world;
      this.mountedCity = this.createCity();
    }
    this.generation++;
    this.requestedRebuild = this.streamedRebuild = this.state.forceRebuild();
    this.simulatedTicks = 0;
    this.travel = 0;
    this.replacePlayer();
  }

  dispose(): void {
    if (this.status === 'disposed') return;
    this.generation++;
    this.city.reset();
    this.player.dispose(this.deps.graphics.scene);
    this.hasSpawned = false;
    this.outcome = 'disposed';
  }
}
