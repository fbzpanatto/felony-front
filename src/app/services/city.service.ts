import { Injectable } from '@angular/core';
import * as THREE from 'three';
import { GraphicsService } from './graphics.service';
import { GameStateService } from './game-state.service';
import { streetServiceGpsTarget } from './game/street-gps';
import { setPlaceRoad } from './game/place-support';
import { setStreetDeck } from './game/vehicle-support';
import { setStreetOverpass } from './game/street-overpass-support';
import { CONFIG } from '../models/constants';
import type { RunWorld } from '../models/run-world';
import { Signals } from './city/signals';
import { selectBreakableRun } from './city/breakables';
import { Buckets } from './city/buckets';
import { ChunkMesh, Chunk } from './city/chunk-mesh';
import { PILOT_REMAP } from './city/pilot-remap';
import { ChunkStreaming } from './city/streaming';
import { CityCollision } from './city/city-collision';
import { organicSurfaceContains, organicSurfaceY, type DistrictSurface } from '../models/organic-district-surfaces';
import type { OrganicChunkFeed, OrganicChunkInspection } from './city/organic-district-chunks';
import { buildStreetWorld, DEFAULT_STREET_SEED, streetSeed, type StreetWorld } from './city/street-world';
import { StreetStreamWorld } from './city/street-stream-world';
import { OpenGround } from './city/open-ground';
import { CAMPOS_LANE_KEY, townLanes } from './places/campos-town/town-lanes';
import { CAMPOS_HOME, CAMPOS_SERVICES } from './places/campos-town/town-services';
import { streetServiceAt } from './city/street-services';
import { drawServiceMarker, SERVICE_ZONE_R } from './city/service-markers';
import { TownPlace } from './places/campos-town/town-place';
import type { Sp070DevSpotKind } from './places/sp070/sp070-dev-spots';
import { Sp070Stream } from './places/sp070/sp070-stream';
import type { Sp070Road } from './places/sp070/sp070-road';
import type { Sp070Sites } from './places/sp070/sp070-sites';
import type { TollArms } from './places/sp070/sp070-sites-mesh';
import { sp070ExitX } from './places/sp070/sp070-road';
import { placeBuckets } from './places/sp070/sp070-sites-mesh';
import { TILE_DEPTH_M, TILE_WIDTH_M, tileKind } from '../models/world-descriptor';
import type { StreamCounters } from './city/street-tile-stream';

export interface ServiceZone { type: 'safe' | 'repair' | 'home'; x: number; z: number; r: number }
export interface Landmark { name: string;x: number;z: number;h: number }

@Injectable({
  providedIn: 'root'
})
export class CityService {
  public services: ServiceZone[] = [];
  public landmarks: Landmark[] = [];

  public get chunks(): Map<string, Chunk> { return this.streaming.chunks; }

  private readonly signals: Signals;
  private readonly mesh: ChunkMesh;
  private readonly streaming: ChunkStreaming;
  private readonly collision: CityCollision;
  private organicPreview: OrganicChunkFeed | null = null;
  private street: StreetWorld | null = null;
  private openGround: OpenGround | null = null;
  private stream: StreetStreamWorld | null = null;
  town: TownPlace | null = null;
  private place: Sp070Stream | null = null;
  private sceneInitialized = false;

  constructor(private graphics: GraphicsService, private gameState: GameStateService) {
    this.signals = new Signals(graphics);
    this.mesh = new ChunkMesh(graphics, this.services);
    this.streaming = new ChunkStreaming(gameState, this.mesh, this.services, this.landmarks, (cx, cy, key) => {
      if (!this.organicPreview) throw new Error(`No street chunk source for ${key}`);
      return this.organicPreview.prepare(cx, cy, key);
    });
    this.collision = new CityCollision(this.streaming, this.signals, graphics);
  }

  get streetWorld(): StreetWorld | null { return this.street; }

  get placeExit(): { readonly x: number; readonly z: number } | null { return this.place?.exitMarker ?? null; }

  init(sc: THREE.Scene) {
    this.mountStreet(sc, buildStreetWorld(this.graphics, streetSeed(), true));
  }

  async initAsync(sc: THREE.Scene): Promise<void> {
    await this.mountStream(sc);
  }

  holdsAt(x: number, z: number): boolean {
    if (this.town?.holds(x,z)) return true;
    if (this.place?.place?.covers(x,z) && !this.place.failed &&
      !this.place.covered(Math.round(x/TILE_WIDTH_M), Math.round(z/TILE_DEPTH_M))) return true;
    if (!this.stream?.inStreetCity(x, z)) return false;
    if (this.stream.holds(x, z)) return true;
    return !this.streaming.chunks.get(`${Math.round(x / CONFIG.CHUNK)},${Math.round(z / CONFIG.CHUNK)}`)?.group.visible;
  }

  isOpenLand(x: number, z: number): boolean {
    return this.stream !== null && tileKind(Math.round(x / TILE_WIDTH_M), Math.round(z / TILE_DEPTH_M)) === 'open';
  }

  get streamCounters(): StreamCounters | null { return this.stream?.counters() ?? null; }

  pinStreetRespawn(chunk: { readonly cx: number; readonly cy: number } | null): ReturnType<StreetStreamWorld['pinRespawn']> {
    return this.stream?.pinRespawn(chunk) ?? null;
  }

  private async mountStream(sc: THREE.Scene): Promise<void> {
    const host = new StreetStreamWorld(this.graphics, DEFAULT_STREET_SEED);
    const world = host.bootCampos();
    this.stream = host;
    this.place = new Sp070Stream(sc, this.graphics.mat, sp070ExitX(world.seed), {
      ports: () => [],
      add: (key, lanes) => host.addPlaceLanes(key, lanes),
      drop: key => host.dropPlaceLanes(key),
      site: (draw, at) => {
        const bk = new Buckets(this.graphics, true, { x: 0, z: 0 });
        bk.remap = PILOT_REMAP;
        draw(bk);
        placeBuckets(bk, at);
        return this.mesh.montarChunk({ key: 'sp070-site', cx: 0, cy: 0, arms: 0, bk, kinds: [], lots: [], chunkServices: [] });
      },
    });
    this.town = new TownPlace(sc, this.graphics.mat);
    this.openGround = new OpenGround(sc, (i,j) => !!this.place?.covered(i,j) || !!this.town?.covered(i,j));
    this.graphics.floatingOrigin = true;
    host.source.onChange = () => this.streaming.invalidate();
    host.onServiceMoved = (from, spot) => {
      if (this.gameState.gpsTarget()?.key === `street:${from.x}:${from.z}`) this.gameState.setStreetGpsTarget(streetServiceGpsTarget(spot));
    };
    this.mountStreet(sc, world);
    if (!await this.town.prepare(world.spawn.x, world.spawn.z)) throw new Error('Campos indisponível');
    const graph = this.town.pursuitAt(CAMPOS_HOME.x, CAMPOS_HOME.z);
    if (!graph) throw new Error('Ruas de Campos indisponíveis');
    const install = host.atlas.add(CAMPOS_LANE_KEY, townLanes(graph.traffic));
    let deadline = performance.now() + 6;
    while (!install.next().done) {
      if (performance.now() < deadline) continue;
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      deadline = performance.now() + 6;
    }
    for (const spot of CAMPOS_SERVICES) {
      const bk = new Buckets(this.graphics, true);
      drawServiceMarker(bk, this.graphics, spot.type, 0, 0, false, 0, 0.16);
      placeBuckets(bk, { ...spot, pitch: Math.atan(spot.grade) });
      const { group } = this.mesh.montarChunk({ key: spot.type, cx: 0, cy: 0, arms: 0, bk, kinds: [], lots: [], chunkServices: [], omitGround: true });
      group.name = 'Campos · ' + spot.type;
    }
  }

  private mountStreet(sc: THREE.Scene, world: StreetWorld): void {
    this.initOrganicPreview(sc, world.source);
    this.street = world;
    setStreetDeck((x, z, out) => world.source.riverDeckAt(x, z, out));
    setStreetOverpass((x, z, out) => world.source.overpassAt(x, z, out));
    selectBreakableRun(true);
    this.signals.initStreet(sc, world.signals, world.ground);
  }

  initOrganicPreview(scene: THREE.Scene, source: OrganicChunkFeed): void {
    if (this.sceneInitialized) throw new Error('Organic preview needs a fresh CityService');
    this.sceneInitialized = true;
    this.organicPreview = source;
    this.mesh.setScene(scene);
    this.streaming.setScene(scene);
    this.streaming.setOrganicPreview(source);
  }

  private world: RunWorld | null = null;

  get guestRun(): RunWorld | null { return this.world; }

  reset(world: RunWorld | null = null) {
    this.world = world;
    this.streaming.reset();
    this.street?.signals.reset();
    this.signals.reset();
    selectBreakableRun(true);
  }

  updateLights(px: number, pz: number) {
    if (this.street) this.signals.updateStreetLights(px, pz, this.street.signals);
  }

  update(px: number, pz: number): void {
    this.stream?.update(px, pz);
    if (this.place) {
      if (this.place.update(px, pz)) this.openGround?.refresh();
      if (this.town?.update(px,pz)) this.openGround?.refresh();
      setPlaceRoad(this.roadAt(px,pz));
    }
    this.openGround?.update(px, pz);
    this.streaming.update(px, pz, this.stream !== null);
  }

  setNight(isNight: boolean): void {
    this.streaming.setNight(isNight);
    this.place?.setNight(isNight);
  }

  get placeSites(): Sp070Sites | null { return this.place?.sites ?? null; }

  roadAt(x: number, z: number) { return this.town?.at(x,z) ?? this.placeRoad; }

  get placeRoad(): Sp070Road | null { return this.place?.place ?? null; }

  async placeRoadReady(kind: Sp070DevSpotKind): Promise<Sp070Road | null> {
    const place = this.place;
    if (!place) return null;
    const road = await place.prepare(kind);
    this.openGround?.refresh();
    return road;
  }

  placeTollArms(plazaId: string): TollArms | undefined { return this.place?.tollArms(plazaId); }

  // shortcut: the street ground ignores the margin; nothing in the street world reads it.
  isOnRoad(x: number, z: number, _margin: number = 0): boolean {
    return (!!this.street && this.street.ground.sample(x, z) && this.street.ground.isRoad) || !!this.roadAt(x,z)?.onRoad(x, z);
  }

  wheelSurface(x: number, z: number): { y: number; absoluteY?: boolean; grass: boolean; finish: DistrictSurface['finish'] } {
    if (this.stream && !this.stream.inStreetCity(x, z)) {
      const road = this.roadAt(x,z);
      const paved = !!road?.onRoad(x,z);
      return { y: road?.groundY(x,z) ?? 0, absoluteY: true, grass: !paved, finish: paved ? 'asphalt' : 'grass' };
    }
    const cx = Math.round(x / CONFIG.CHUNK), cz = Math.round(z / CONFIG.CHUNK);
    const data = this.chunks.get(`${cx},${cz}`)?.group.userData;
    const organic = data?.['organic'] as OrganicChunkInspection | undefined;
    let y = organic ? 0 : this.isOnRoad(x, z) ? 0 : CONFIG.SIDEWALK_H;
    let finish: DistrictSurface['finish'] = y > 0 ? 'paving' : 'asphalt';
    if (organic) {
      for (const surface of organic.surfaces) {
        if (!organicSurfaceContains(surface, x, z)) continue;
        const level = organicSurfaceY(surface, x, z);
        if (level < y) continue;
        y = level;
        finish = surface.finish;
      }
    }
    return { y, grass: finish === 'grass', finish };
  }

  collideBuildings(pos: THREE.Vector2, radius: number, out: THREE.Vector2, includeLotBoundary = false): THREE.Vector2 | null {
    const source = includeLotBoundary ? this.street?.source : undefined;
    const lotHit = source?.collideLotBoundary(pos, radius, out);
    const hit = lotHit ?? this.collision.collideBuildings(pos, radius, out, source !== undefined);
    return this.street ? this.pushInsideEdge(pos, radius, out, hit) : hit;
  }

  private pushInsideEdge(pos: THREE.Vector2, radius: number, out: THREE.Vector2, hit: THREE.Vector2 | null): THREE.Vector2 | null {
    let nx = hit ? out.x : 0, nz = hit ? out.y : 0;
    let pushed = false;
    if (this.stream) {
      const wall = this.stream.pushOut(pos, radius);
      if (wall) { nx += wall.nx; nz += wall.nz; pushed = true; }
    } else {
      const { minX, maxX, minZ, maxZ } = this.street!.extent;
      if (pos.x - radius < minX) { pos.x = minX + radius; nx += 1; pushed = true; }
      else if (pos.x + radius > maxX) { pos.x = maxX - radius; nx -= 1; pushed = true; }
      if (pos.y - radius < minZ) { pos.y = minZ + radius; nz += 1; pushed = true; }
      else if (pos.y + radius > maxZ) { pos.y = maxZ - radius; nz -= 1; pushed = true; }
    }
    if (!pushed) return hit;
    const length = Math.hypot(nx, nz);
    return length > 0 ? out.set(nx / length, nz / length) : out.set(nx, nz);
  }

  smashProps(pos: THREE.Vector2, radius: number, vel: THREE.Vector2): number {
    return this.collision.smashProps(pos, radius, vel);
  }

  collideSignals(pos: THREE.Vector2, radius: number, out: THREE.Vector2): THREE.Vector2 | null {
    return this.collision.collideSignals(pos, radius, out);
  }

  serviceAt(x: number, z: number, height = 0): ServiceZone | null {
    if (this.town) {
      const s = streetServiceAt(CAMPOS_SERVICES, x, z, height);
      return s ? { type: s.type, x: s.x, z: s.z, r: SERVICE_ZONE_R } : null;
    }
    if (height > 1.5) return null;
    for (const s of this.services) {
      const dx = s.x - x, dz = s.z - z;
      if (dx * dx + dz * dz < s.r * s.r) return s;
    }
    return null;
  }
}
