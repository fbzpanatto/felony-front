import { Injectable } from '@angular/core';
import * as THREE from 'three';
import { GraphicsService } from './graphics.service';
import { GameStateService } from './game-state.service';
import { setPlaceRoad } from './game/place-support';
import { setOrganicSurfaces } from './game/vehicle-support';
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
import type { OrganicChunkFeed, OrganicChunkInspection } from './city/chunk-feed';
import type { DriveWorld, PreviewWorld } from './city/drive-world';
import { CamposWorld } from './places/campos-town/campos-world';
import { OpenGround } from './city/open-ground';
import { CAMPOS_LANE_KEY, townLanes } from './places/campos-town/town-lanes';
import { CAMPOS_HOME, CAMPOS_SERVICES } from './places/campos-town/town-services';
import { streetServiceAt } from './city/street-services';
import { drawServiceMarker, SERVICE_ZONE_R } from './city/service-markers';
import { TownPlace } from './places/campos-town/town-place';
import { SAO_PAULO_LANE_KEY } from './places/sao-paulo/sao-paulo-lanes';
import { saoPauloPorts } from './places/sao-paulo/sao-paulo-portal';
import type { StreetTileLanes } from './traffic/street/lane-graph';
import type { Sp070DevSpotKind } from './places/sp070/sp070-dev-spots';
import { Sp070Stream } from './places/sp070/sp070-stream';
import type { Sp070Road } from './places/sp070/sp070-road';
import type { Sp070Sites } from './places/sp070/sp070-sites';
import type { TollArms } from './places/sp070/sp070-sites-mesh';
import { sp070ExitX } from './places/sp070/sp070-road';
import { placeBuckets } from './places/sp070/sp070-sites-mesh';
import { TILE_DEPTH_M, TILE_WIDTH_M, tileKind } from '../models/world-descriptor';

import { walkHeight } from './places/campos-town/girardi-walk';
import { TyreContactService } from './challenges/tyre-contact.service';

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
  private readonly serviceMarkers: THREE.Object3D[] = [];
  private street: DriveWorld | null = null;
  private openGround: OpenGround | null = null;
  private campos: CamposWorld | null = null;
  town: TownPlace | null = null;
  private saoPauloLanes?: StreetTileLanes;
  private place: Sp070Stream | null = null;
  private sceneInitialized = false;

  constructor(private graphics: GraphicsService, private readonly gameState: GameStateService,
    readonly tyres: TyreContactService = new TyreContactService()) {
    this.signals = new Signals(graphics);
    this.mesh = new ChunkMesh(graphics, this.services);
    this.streaming = new ChunkStreaming(gameState, this.mesh, this.services, this.landmarks, (cx, cy, key) => {
      if (!this.organicPreview) throw new Error(`No street chunk source for ${key}`);
      return this.organicPreview.prepare(cx, cy, key);
    });
    this.collision = new CityCollision(this.streaming, this.signals, graphics);
  }

  get streetWorld(): DriveWorld | null { return this.street; }

  get placeExit(): { readonly x: number; readonly z: number } | null { return this.place?.exitMarker ?? null; }

  async initAsync(sc: THREE.Scene): Promise<void> {
    await this.mountStream(sc);
  }

  holdsAt(x: number, z: number): boolean {
    if (this.town?.holds(x,z)) return true;
    if (this.place?.place?.covers(x,z) && !this.place.failed &&
      !this.place.covered(Math.round(x/TILE_WIDTH_M), Math.round(z/TILE_DEPTH_M))) return true;
    return false;
  }

  isOpenLand(x: number, z: number): boolean {
    return this.campos !== null && tileKind(Math.round(x / TILE_WIDTH_M), Math.round(z / TILE_DEPTH_M)) === 'open';
  }

  private async mountStream(sc: THREE.Scene): Promise<void> {
    const world = new CamposWorld();
    this.campos = world;
    this.place = new Sp070Stream(sc, this.graphics.mat, sp070ExitX(world.seed), {
      ports: saoPauloPorts,
      pumpLanes: () => world.update(),
      add: (key, lanes) => world.addPlaceLanes(key, lanes),
      drop: key => world.dropPlaceLanes(key),
      site: (draw, at) => {
        const bk = new Buckets(this.graphics, true, { x: 0, z: 0 });
        bk.remap = PILOT_REMAP;
        draw(bk);
        placeBuckets(bk, at);
        return this.mesh.montarPassos({ key: 'sp070-site', cx: 0, cy: 0, arms: 0, bk, kinds: [], lots: [], chunkServices: [] });
      },
    });
    this.town = new TownPlace(sc, this.graphics.mat);
    this.openGround = new OpenGround(sc, (i,j) => !!this.place?.covered(i,j) || !!this.town?.covered(i,j));
    this.graphics.floatingOrigin = true;
    this.initScene(sc);
    setPlaceRoad(this);
    setOrganicSurfaces(null);
    this.mountStreet(sc, world);
    if (!await this.town.prepare(world.spawn.x, world.spawn.z)) throw new Error('Campos indisponível');
    const graph = this.town.pursuitAt(CAMPOS_HOME.x, CAMPOS_HOME.z);
    if (!graph) throw new Error('Ruas de Campos indisponíveis');
    const install = world.lanes.add(CAMPOS_LANE_KEY, townLanes(graph.traffic));
    let deadline = performance.now() + 6;
    while (!install.next().done) {
      if (performance.now() < deadline) continue;
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      deadline = performance.now() + 6;
    }
    this.serviceMarkers.length = 0;
    for (const spot of CAMPOS_SERVICES) {
      const bk = new Buckets(this.graphics, true);
      drawServiceMarker(bk, this.graphics, spot.type, 0, 0, false, 0, 0.16);
      placeBuckets(bk, { ...spot, pitch: Math.atan(spot.grade) });
      const { group } = this.mesh.montarChunk({ key: spot.type, cx: 0, cy: 0, arms: 0, bk, kinds: [], lots: [], chunkServices: [], omitGround: true });
      group.name = 'Campos · ' + spot.type;
      group.visible = this.gameState.isGameStarted();
      this.serviceMarkers.push(group);
    }
  }

  initStreetPreview(sc: THREE.Scene, world: PreviewWorld): void {
    this.initOrganicPreview(sc, world.source);
    setOrganicSurfaces(world.source);
    this.mountStreet(sc, world);
  }

  private mountStreet(sc: THREE.Scene, world: DriveWorld): void {
    this.street = world;
    selectBreakableRun(true);
    this.signals.initStreet(sc, world.signals, world.ground);
  }

  initOrganicPreview(scene: THREE.Scene, source: OrganicChunkFeed): void {
    setPlaceRoad(null);
    this.initScene(scene);
    this.organicPreview = source;
    this.streaming.setOrganicPreview(source);
  }

  private initScene(scene: THREE.Scene): void {
    if (this.sceneInitialized) throw new Error('City scene already initialized');
    this.sceneInitialized = true;
    this.mesh.setScene(scene);
    this.streaming.setScene(scene);
  }

  private world: RunWorld | null = null;

  get guestRun(): RunWorld | null { return this.world; }

  reset(world: RunWorld | null = null) {
    this.world = world;
    this.tyres.street.reset();
    this.streaming.reset();
    this.street?.signals.reset();
    this.signals.reset();
    selectBreakableRun(true);
  }

  updateLights(px: number, pz: number) {
    if (this.street) this.signals.updateStreetLights(px, pz, this.street.signals);
  }

  update(px: number, pz: number): void {
    this.campos?.update();
    if (this.place) {
      const playing = this.gameState.isGameStarted();
      if (this.serviceMarkers[0]?.visible !== playing) {
        for (const marker of this.serviceMarkers) marker.visible = playing;
      }
      const target = this.gameState.gpsTarget();
      if (target && !this.town?.at(target.x, target.z)) this.place.request();
      if (this.place.update(px, pz)) this.openGround?.refresh();
      if (this.town?.update(px,pz)) this.openGround?.refresh();
      const lanes = this.town?.saoPauloLanes;
      if (lanes && lanes !== this.saoPauloLanes) this.campos?.addPlaceLanes(SAO_PAULO_LANE_KEY, this.saoPauloLanes = lanes);
    }
    this.openGround?.update(px, pz);
    if (this.organicPreview) this.streaming.update(px, pz, false);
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
    if (this.campos) {
      const road = this.roadAt(x,z);
      const paved = !!road?.onRoad(x,z);
      const walk = !paved && road && 'origin' in road && road.pack.manifest.place === 'campos-town' &&
        walkHeight(x - road.origin.x, z - road.origin.z) !== undefined;
      return { y: road?.groundY(x,z) ?? 0, absoluteY: true, grass: !paved && !walk,
        finish: paved ? 'asphalt' : walk ? 'paving' : 'grass' };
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
    if (this.campos) {
      const wall = this.campos.pushOut(pos, radius);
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
