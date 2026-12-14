import * as THREE from 'three';
import { CONFIG } from '../../src/app/models/constants';
import { Vehicle } from '../../src/app/models/vehicle';
import type { VehicleType } from '../../src/app/models/types';
import { buildStreetStreamTile, type StreetTile } from '../../src/app/models/organic-street-region';
import { buildStreetTileCity, newStreetTileCityMemo, tileOwnsNode } from '../../src/app/models/organic-street-tile-city';
import { TILE_DEPTH_M, TILE_WIDTH_M, CITY_TILE_RADIUS } from '../../src/app/models/world-descriptor';
import { mulberry32 } from '../../src/app/models/utils';
import { measure } from '../../src/app/services/city/street-measure';
import { DEFAULT_STREET_SEED } from '../../src/app/services/city/street-world';
import { BatchCuller } from '../../src/app/services/city/batch-cull';
import { applyIsoFrustum } from '../../src/app/services/graphics/scene-rig';
import { rideStreetDeck } from '../../src/app/services/game/vehicle-support';
import { setPlaceRoad } from '../../src/app/services/game/place-support';
import { loadSp070 } from '../../src/app/services/places/sp070/sp070-pack';
import { sp070LanesSteps, sp070Ports } from '../../src/app/services/places/sp070/sp070-lanes';
import { assembleSp070, buildCarriageway, runToEnd, sp070ExitX, type Sp070Road } from '../../src/app/services/places/sp070/sp070-road';
import { TrafficSensors } from '../../src/app/services/traffic/sensors';
import { TrafficSpawner } from '../../src/app/services/traffic/spawn';
import { LaneAtlas } from '../../src/app/services/traffic/street/lane-atlas';
import { buildStreetTileLanes, type StreetTileLanes } from '../../src/app/services/traffic/street/lane-graph';
import { StreetTraffic, type StreetTrafficContext } from '../../src/app/services/traffic/street/street-traffic';
import { VehiclePool } from '../../src/app/services/traffic/vehicle-pool';
import { Ghost } from './soak-harness';

const CAM_LEAD_SMOOTH = 2.5, CAM_LEAD_AHEAD = 0.2, CAM_LEAD_FAST = 0.15;
const ASPECT = 16 / 9;
const MIX: readonly VehicleType[] = ['sedan', 'sedan', 'sedan', 'hatch', 'muscle', 'pickup', 'van', 'taxi', 'bus', 'truck', 'semi'];
const MIN_LIFE = 60, CYCLE_FRAMES = 180, MAX_FLASH = 3, Y_TOLERANCE = 0.5;

interface TileData { readonly i: number; readonly j: number; readonly key: string; readonly lanes: StreetTileLanes }
interface Life { born: number; screen: number; lastVisible: boolean; firstVisible: boolean }
export interface FlashRow {
  speed: number; visibleAvg: number; emptyPct: number; atMostOnePct: number; promotions: number; shortLives: number; cycles: number; removedInView: number; flashes: number; poppedIn: number; yOffsets: number;
  paths: Record<string, number>;
}

export async function loadWorld(): Promise<{ road: Sp070Road; tiles: TileData[]; start: { x: number; z: number } }> {
  const exitX = sp070ExitX(DEFAULT_STREET_SEED);
  const bases = new Map<string, StreetTile>();
  const nets = (i: number, j: number): StreetTile => {
    const key = `${i},${j}`;
    if (!bases.has(key)) bases.set(key, buildStreetStreamTile(DEFAULT_STREET_SEED, i, j) as StreetTile);
    return bases.get(key)!;
  };
  const built = buildStreetTileCity(DEFAULT_STREET_SEED, 0, -CITY_TILE_RADIUS, nets, measure, newStreetTileCityMemo());
  if ('status' in built) throw new Error(built.reason);
  const ports = sp070Ports(buildStreetTileLanes(built.network, built.geometry, { seam: built.seam, border: built.borderJunctions, owns: node => tileOwnsNode(0, -CITY_TILE_RADIUS, node) }));
  const pack = await loadSp070();
  const west = runToEnd(buildCarriageway(pack, 'w', exitX, pack.heightAt));
  const east = runToEnd(buildCarriageway(pack, 'e', exitX, (x, z) => west.terrainHeight(x, z)));
  const road = runToEnd(assembleSp070(pack, east, west, exitX));
  const lanes = runToEnd(sp070LanesSteps(road, ports));
  const tiles: TileData[] = [];
  let start: { x: number; z: number } | null = null;
  for (let j = -50; j <= -5; j++) for (let i = -3; i <= 10; i++) {
    if (!lanes.has(i, j)) continue;
    const tile = runToEnd(lanes.tile(i, j));
    if (!tile) continue;
    tiles.push({ i, j, key: `${i},${j}`, lanes: tile });
    const first = tile.graph.paths.find(p => p.edgeId === 'sp070|e|r0.0');
    if (first && !start) start = { x: first.xs[0]!, z: first.zs[0]! };
  }
  if (!start) throw new Error('no eastbound r0.0 lane');
  return { road, tiles, start };
}

function drain(steps: Generator<void, void, void>): void {
  while (!steps.next().done);
}

export function flashRun(world: Awaited<ReturnType<typeof loadWorld>>, speed: number, seconds: number): FlashRow {
  const { road, tiles, start } = world;
  setPlaceRoad(road);
  const realRandom = Math.random;
  Math.random = mulberry32(0x5eed + speed);
  try {
    const atlas = new LaneAtlas();
    const active = new Set<string>();
    const manage = (x: number, z: number): void => {
      const ci = Math.round(x / TILE_WIDTH_M), cj = Math.round(z / TILE_DEPTH_M);
      for (const tile of tiles) {
        const d = Math.max(Math.abs(tile.i - ci), Math.abs(tile.j - cj));
        if (d <= 1 && !active.has(tile.key)) { drain(atlas.add(tile.key, tile.lanes)); active.add(tile.key); }
        else if (d >= 2 && active.has(tile.key)) { drain(atlas.remove(tile.key)); active.delete(tile.key); }
      }
    };
    manage(start.x, start.z);
    const scene = new THREE.Scene();
    const cars: Vehicle[] = [];
    const player = new Vehicle('player', 'sedan', 0x888888, {} as never);
    const factory = {
      randomTrafficType: (): VehicleType => MIX[Math.floor(Math.random() * MIX.length)]!,
      colorFor: (): number => 0x888888, variantFor: (): number => 0,
      createMesh: (t: Vehicle): void => { t.mesh = new THREE.Group(); },
      createTrailerMesh: (t: Vehicle): void => { t.mesh = new THREE.Group(); },
      lampMatTail: null, lampMatBrake: null,
    };
    const spawner = new TrafficSpawner(factory as never, new VehiclePool(), cars);
    spawner.setScene(scene);
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 2000);
    applyIsoFrustum(cam, CONFIG.CAM_ISO_D_FAST, ASPECT);
    const cull = new BatchCuller();
    const focus = new THREE.Vector3();
    const lead = { x: 0, z: 0 };
    const frustum = new THREE.Frustum();
    const projView = new THREE.Matrix4();
    const box = new THREE.Box3();
    let focusY = 0;
    const graphics = {
      spawnCamera: true,
      inView: (x: number, z: number, m: number): boolean => cull.inView(x, focusY, z, m),
      sparks: (): void => undefined, explosion: (): void => undefined, fxY: 0, engineSmoke: (): void => undefined,
    };
    const traffic = new StreetTraffic({
      seed: DEFAULT_STREET_SEED, graph: atlas, spawner, pool: new VehiclePool(), cars, sensors: new TrafficSensors({ isOnRoad: () => true }),
      graphics: graphics as never, vehicleFactory: factory as never,
      city: { collideBuildings: () => null } as never, audio: { explosion: () => undefined, horn: () => undefined } as never, scene,
      inView: (x: number, z: number): boolean => graphics.inView(x, z, 12),
    });
    const ctx = {
      player, time: 0, heat: 0, isActiveVehicle: (v: Vehicle): boolean => v === player,
      forEachVehicle: () => undefined,
      forEachVehicleInto: (x, z, out, radius = 24) => { for (const v of cars) if ((v.pos.x - x) ** 2 + (v.pos.y - z) ** 2 <= radius * radius) out.push(v); },
    } satisfies StreetTrafficContext;
    const ghost = new Ghost(atlas, player, true, start, speed);
    ghost.advance(0);
    rideStreetDeck(player);
    focus.set(player.pos.x, player.roadY, player.pos.y);
    focusY = focus.y;
    const [ox, oy, oz] = CONFIG.CAM_ISO_OFFSET;
    const place = (): void => {
      cam.position.set(focus.x + ox, focus.y + oy, focus.z + oz);
      cam.lookAt(focus);
      cam.updateMatrixWorld();
      cull.tick({ shadowMap: { enabled: false } } as never, cam, cam, { x: 0, z: 0 });
      projView.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projView);
    };
    place();
    traffic.initialSpawn(player, (x, z) => graphics.inView(x, z, 12));

    const row: FlashRow = { speed, visibleAvg: 0, emptyPct: 0, atMostOnePct: 0, promotions: 0, shortLives: 0, cycles: 0, removedInView: 0, flashes: 0, poppedIn: 0, yOffsets: 0, paths: {} };
    const live = new Map<string, Life>();
    const lastRemoved = new Map<string, { f: number; path: string }>();
    const dt = CONFIG.FIXED_DT;
    const frames = Math.round(seconds / dt);
    let lastTile = '';
    let prev = { demoted: 0, evicted: 0, dropped: 0 };
    const onScreen = (v: Vehicle): boolean => {
      const r = Math.hypot(v.halfLen, v.spec.wid * 0.5);
      const y = v.mesh!.position.y;
      box.min.set(v.pos.x - r, y, v.pos.y - r);
      box.max.set(v.pos.x + r, y + v.spec.hgt, v.pos.y + r);
      return frustum.intersectsBox(box);
    };
    for (let f = 0; f < frames; f++) {
      ctx.time = f * dt;
      ghost.advance(dt);
      rideStreetDeck(player);
      const here = `${Math.round(player.pos.x / TILE_WIDTH_M)},${Math.round(player.pos.y / TILE_DEPTH_M)}`;
      if (here !== lastTile) { lastTile = here; manage(player.pos.x, player.pos.y); }
      traffic.update(dt, ctx, CONFIG.MAX_TRAFFIC, CONFIG.TRAFFIC_SPAWN_RATE);
      const dd = traffic.stats.demoted - prev.demoted, ev = traffic.stats.evicted - prev.evicted, dr = atlas.counters.droppedInView - prev.dropped;
      prev = { demoted: traffic.stats.demoted, evicted: traffic.stats.evicted, dropped: atlas.counters.droppedInView };

      const spd = Math.hypot(player.vel.x, player.vel.y);
      const k = Math.min(1, spd / 45);
      const kLead = 1 - Math.exp(-CAM_LEAD_SMOOTH * dt);
      const gain = CAM_LEAD_AHEAD * k + CAM_LEAD_FAST * k * k + 1 / CONFIG.CAM_LERP;
      lead.x += (player.vel.x * gain - lead.x) * kLead;
      lead.z += (player.vel.y * gain - lead.z) * kLead;
      const lerp = 1 - Math.exp(-CONFIG.CAM_LERP * dt);
      focus.x += (player.pos.x + lead.x - focus.x) * lerp;
      focus.z += (player.pos.y + lead.z - focus.z) * lerp;
      focus.y += (player.roadY - focus.y) * lerp;
      focusY = focus.y;
      place();

      const seen = new Set<string>();
      let shown = 0;
      for (const c of cars) {
        if (c.isTrailer || !c.streetId || !c.mesh) continue;
        seen.add(c.streetId);
        const visible = c.mesh.visible && onScreen(c);
        let life = live.get(c.streetId);
        if (!life) {
          life = { born: f, screen: 0, lastVisible: false, firstVisible: visible };
          live.set(c.streetId, life);
          row.promotions++;
          const last = lastRemoved.get(c.streetId);
          if (last !== undefined && f - last.f <= CYCLE_FRAMES) { row.cycles++; if (process.env["FLASH_DEBUG"]) console.log(`cycle ${c.streetId} removed ${last.f} via ${last.path} promoted ${f} visible ${visible}`); }
          const ground = road.groundY(c.pos.x, c.pos.y);
          if (ground !== null && Math.abs(c.mesh.position.y - ground) > Y_TOLERANCE) row.yOffsets++;
        }
        life.lastVisible = visible;
        if (visible) { life.screen++; shown++; }
      }
      row.visibleAvg += shown / frames;
      if (shown === 0) row.emptyPct += 100 / frames;
      if (shown <= 1) row.atMostOnePct += 100 / frames;
      for (const [id, life] of live) {
        if (seen.has(id)) continue;
        live.delete(id);
                const path = dr > 0 ? 'tileDrop' : ev > 0 ? 'evicted' : dd > 0 ? 'demoted' : 'recycled';
        lastRemoved.set(id, { f, path });
        row.paths[path] = (row.paths[path] ?? 0) + 1;
        if (life.lastVisible) row.removedInView++;
        if (f - life.born < MIN_LIFE) row.shortLives++;
        if (life.screen > 0 && life.screen <= MAX_FLASH) { row.flashes++; if (life.firstVisible) row.poppedIn++; }
      }
    }
    return row;
  } finally {
    Math.random = realRandom;
    setPlaceRoad(null);
  }
}
