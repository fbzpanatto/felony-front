import * as THREE from 'three';
import { CONFIG } from '../../src/app/models/constants';
import { organicSurfaceContains, sampleOrganicDistrictSurface } from '../../src/app/models/organic-district-surfaces';
import type { StreetCity } from '../../src/app/models/organic-street-city';
import { buildStreetRegion } from '../../src/app/models/organic-street-region';
import type { NativeParcelMeasure } from '../../src/app/models/organic-district-parcels';
import type { VehicleType } from '../../src/app/models/types';
import { Vehicle } from '../../src/app/models/vehicle';
import type { WheelFinish } from '../../src/app/models/vehicle-physics';
import { ChunkMesh, type PreparoDeChunk } from '../../src/app/services/city/chunk-mesh';
import { CityCollision } from '../../src/app/services/city/city-collision';
import { materializeOrganicDistrictNative, measureOrganicDistrictNative } from '../../src/app/services/city/organic-district-native';
import { organicSurfaceY } from '../../src/app/services/city/organic-district-surfaces';
import { StreetCityChunkSource } from '../../src/app/services/city/organic-street-chunks';
import { Signals } from '../../src/app/services/city/signals';
import { ChunkStreaming } from '../../src/app/services/city/streaming';
import { WorldHit, type WorldHitCity } from '../../src/app/services/game/world-hit';

export const MAIN_SEEDS = ['00000000000000000000000000000000', '12345678901234567890123456789012', 'deadbeefdeadbeefdeadbeefdeadbeef'];
export type ProbeMode = 'before' | 'after';

export interface SeedReport {
  readonly seed: string;
  readonly trials: number;
  readonly contactTrials: number;
  readonly invisibleStops: number;
  readonly penetrations: number;
  readonly holes: Readonly<Record<string, number>>;
  readonly landmarkHoles: readonly string[];
  readonly waterPoints: number;
  readonly waterUncovered: number;
}

export interface SpeedRow { readonly type: string; readonly asphalt: number; readonly paving: number; readonly grass: number }

const DT = CONFIG.FIXED_DT;
const TRIAL_S = 5;
const START_SPEED = 12;
const SAMPLE_EVERY = 4;
const MAX_TRIALS = 160;
const RAYS = 16;
const RAY_MAX = 45;
const RAY_STEP = 0.5;
const PROP_USES = new Set(['tree', 'lamp', 'bench']);
const TYPES: readonly VehicleType[] = ['gol', 'muscle'];

const material = new THREE.MeshBasicMaterial();
const shared = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const graphics = {
  geo: new Proxy({ box: new THREE.BoxGeometry(), plane: shared, roadPlane: shared } as Record<string, THREE.BufferGeometry>, { get: (o, key: string) => o[key] ?? shared }),
  mat: { solid: material },
  cityBatch: (key: string) => ({ key, shadow: false }),
  batchCull: { attach: () => {} },
} as never;

const assets = new Map<string, ReturnType<NativeParcelMeasure>>();
const measure: NativeParcelMeasure = (use, seed) => {
  const key = `${use}/${seed}`;
  if (!assets.has(key)) assets.set(key, measureOrganicDistrictNative(use, seed));
  return assets.get(key)!;
};

function cityOf(seed: string): StreetCity {
  const result = buildStreetRegion(seed, measure);
  if ('status' in result) throw new Error(`${seed}: ${result.reason}`);
  return result.city;
}

function drain(work: Generator<void, PreparoDeChunk, void>): PreparoDeChunk {
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

interface World {
  readonly city: StreetCity;
  readonly feed: StreetCityChunkSource;
  readonly collision: CityCollision;
  readonly water: readonly (readonly Tri[])[];
  readonly keys: string[];
}

type Tri = readonly [number, number, number, number, number, number];

function outline(geo: THREE.BufferGeometry, matrix: THREE.Matrix4, ox: number, oz: number): Tri[] {
  const positions = geo.getAttribute('position');
  const index = geo.getIndex();
  const count = index ? index.count : positions.count;
  const v = new THREE.Vector3();
  const at = (k: number): [number, number] => {
    v.fromBufferAttribute(positions, index ? index.getX(k) : k).applyMatrix4(matrix);
    return [v.x + ox, v.z + oz];
  };
  const tris: Tri[] = [];
  for (let k = 0; k + 2 < count; k += 3) tris.push([...at(k), ...at(k + 1), ...at(k + 2)]);
  return tris;
}

function inTris(tris: readonly Tri[], x: number, z: number): boolean {
  for (const [ax, az, bx, bz, cx, cz] of tris) {
    const d1 = (x - bx) * (az - bz) - (ax - bx) * (z - bz);
    const d2 = (x - cx) * (bz - cz) - (bx - cx) * (z - cz);
    const d3 = (x - ax) * (cz - az) - (cx - ax) * (z - az);
    if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) return true;
  }
  return false;
}

function mount(seed: string): World {
  const city = cityOf(seed);
  const feed = new StreetCityChunkSource(graphics, city);
  const scene = new THREE.Scene();
  const mesh = new ChunkMesh(graphics, [], []);
  mesh.setScene(scene);
  const state = { quality: () => 'HIGH', forceRebuild: () => 0 } as never;
  const stream = new ChunkStreaming(state, mesh, [], [], [], (i, j, key) => feed.prepare(i, j, key));
  stream.setScene(scene);
  stream.setOrganicPreview(feed);
  const water: Tri[][] = [];
  const keys: string[] = [];
  for (const [key, { i, j }] of feed.cells) {
    const prepared = drain(feed.prepare(i, j, key));
    for (const [batch, entries] of prepared.bk.b) {
      keys.push(batch);
      if (batch !== 'parkWater') continue;
      for (const { geo, matrix } of entries) water.push(outline(geo, matrix, i * CONFIG.CHUNK, j * CONFIG.CHUNK));
    }
    stream.chunks.set(key, mesh.montarChunk(prepared));
  }
  return { city, feed, collision: new CityCollision(stream, new Signals(graphics), graphics), water, keys };
}

function worldHitCity(world: World, lots: boolean): WorldHitCity {
  const { feed, collision } = world;
  const onRoad = (x: number, z: number): boolean => sampleOrganicDistrictSurface(feed.physical, x, z)?.isRoad === true;
  return {
    collideBuildings: (pos, radius, out) => lots
      ? feed.collideLotBoundary(pos, radius, out) ?? collision.collideBuildings(pos, radius, out, true)
      : collision.collideBuildings(pos, radius, out),
    collideSignals: () => null,
    smashProps: () => 0,
    isOnRoad: onRoad,
    wheelSurface: (x, z) => {
      const cell = feed.inspect(Math.round(x / CONFIG.CHUNK), Math.round(z / CONFIG.CHUNK));
      let y = cell ? 0 : onRoad(x, z) ? 0 : CONFIG.SIDEWALK_H;
      let finish: WheelFinish = y > 0 ? 'paving' : 'asphalt';
      for (const surface of cell?.surfaces ?? []) {
        if (!organicSurfaceContains(surface, x, z)) continue;
        const level = organicSurfaceY(surface, x, z);
        if (level < y) continue;
        y = level;
        finish = surface.finish;
      }
      return { y, grass: finish === 'grass', finish };
    },
  };
}

interface Trial { readonly x: number; readonly z: number; readonly heading: number; readonly type: VehicleType }

function nearestRoad(world: World, cx: number, cz: number): { x: number; z: number; dx: number; dz: number } | null {
  const road = worldHitCity(world, false).isOnRoad;
  let best: { x: number; z: number; dx: number; dz: number; d: number } | null = null;
  for (let k = 0; k < RAYS; k++) {
    const a = (k / RAYS) * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a);
    for (let d = RAY_STEP; d <= RAY_MAX; d += RAY_STEP) {
      if (!road(cx + dx * d, cz + dz * d)) continue;
      if (!best || d < best.d) best = { x: cx + dx * d, z: cz + dz * d, dx, dz, d };
      break;
    }
  }
  return best;
}

function trialsOf(world: World): Trial[] {
  const trials: Trial[] = [];
  const placements = world.city.parcels.placements.filter(p => !PROP_USES.has(p.use));
  for (let i = 0; i < placements.length && trials.length < MAX_TRIALS; i += SAMPLE_EVERY) {
    const p = placements[i]!;
    const cx = p.xCm / 100, cz = p.zCm / 100;
    const hit = nearestRoad(world, cx, cz);
    if (!hit) continue;
    const road = worldHitCity(world, false).isOnRoad;
    let back = 0;
    while (back < 6 && road(hit.x + hit.dx * (back + 1), hit.z + hit.dz * (back + 1))) back++;
    const sx = hit.x + hit.dx * back, sz = hit.z + hit.dz * back;
    trials.push({ x: sx, z: sz, heading: Math.atan2(-hit.dx, -hit.dz), type: TYPES[trials.length % TYPES.length]! });
  }
  return trials;
}

const CONTROLS = { throttle: 1, brake: 0, steer: 0, handbrake: false };
const probe = new THREE.Vector2();
const normal = new THREE.Vector2();

function solidAt(world: World, x: number, z: number, radius: number): boolean {
  return world.collision.collideBuildings(probe.set(x, z), radius, normal) !== null;
}

function runTrial(world: World, lots: boolean, t: Trial): { contact: boolean; invisible: number; penetrations: number } {
  const hit = new WorldHit(worldHitCity(world, lots));
  const car = new Vehicle('player', t.type, 0x888888, { variant: 0 });
  car.pos.set(t.x, t.z);
  car.angle = t.heading;
  car.speed = START_SPEED;
  car.vel.set(Math.sin(t.heading) * START_SPEED, Math.cos(t.heading) * START_SPEED);
  car.groundAt = hit.groundFor(car);
  const terrain = { surfaceAt: (x: number, z: number): WheelFinish => hit.surfaceAt(car, x, z) };
  const city = worldHitCity(world, false);
  let contact = false, invisible = 0, penetrations = 0;
  for (let f = 0; f < TRIAL_S / DT; f++) {
    car.step(DT, CONTROLS, city.isOnRoad(car.pos.x, car.pos.y, 0), 0, terrain);
    hit.resolve(car, DT);
    hit.curb(car);
    const fx = Math.sin(car.angle), fz = Math.cos(car.angle);
    if (car.contact >= 0.12) {
      contact = true;
      if (!solidAt(world, car.pos.x + fx * car.halfLen, car.pos.y + fz * car.halfLen, car.radius + 0.6)) invisible++;
    }
    const tip = car.halfLen - 0.3;
    for (const k of [-1, 0, 1]) if (solidAt(world, car.pos.x + fx * tip * k, car.pos.y + fz * tip * k, 0.02)) { penetrations++; break; }
  }
  return { contact, invisible, penetrations };
}

function waterScan(world: World): { points: number; uncovered: number } {
  let points = 0, uncovered = 0;
  for (const tris of world.water) {
    const xs = tris.flatMap(t => [t[0], t[2], t[4]]), zs = tris.flatMap(t => [t[1], t[3], t[5]]);
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 1) for (let z = Math.min(...zs); z <= Math.max(...zs); z += 1) {
      if (!inTris(tris, x, z) || !inTris(tris, x + 1, z) || !inTris(tris, x - 1, z) || !inTris(tris, x, z + 1) || !inTris(tris, x, z - 1)) continue;
      points++;
      if (!solidAt(world, x, z, 0.05)) uncovered++;
    }
  }
  return { points, uncovered };
}

function holeScan(world: World): { holes: Record<string, number>; landmarks: string[] } {
  const holes: Record<string, number> = {};
  for (const p of world.city.parcels.placements) {
    if (solidAt(world, p.xCm / 100, p.zCm / 100, 0.05)) continue;
    holes[p.use] = (holes[p.use] ?? 0) + 1;
  }
  const landmarks: string[] = [];
  for (const l of world.city.landmarks) {
    if (!solidAt(world, l.xCm / 100, l.zCm / 100, 0.05)) landmarks.push(`${l.kind}:${l.id}`);
  }
  return { holes, landmarks };
}

const worlds = new Map<string, World>();

export function seedReport(seed: string, mode: ProbeMode): SeedReport {
  const world = worlds.get(seed) ?? mount(seed);
  if (process.env['PROBE_DEBUG']) console.log(seed.slice(0, 4), world.city.landmarks.map(l => l.kind).join(','), world.water.length, world.water.map(t => { const xs = t.flatMap(q => [q[0], q[2], q[4]]); return (Math.max(...xs) - Math.min(...xs)).toFixed(1); }).join(','), world.city.landmarks.map(l => l.sizeCm / 100).join(','));
  worlds.set(seed, world);
  const trials = trialsOf(world);
  let contactTrials = 0, invisibleStops = 0, penetrations = 0;
  for (const t of trials) {
    const r = runTrial(world, mode === 'before', t);
    if (r.contact) contactTrials++;
    if (r.invisible > 0) invisibleStops++;
    if (r.penetrations > 0) penetrations++;
  }
  const scan = holeScan(world);
  const water = waterScan(world);
  return { seed, trials: trials.length, contactTrials, invisibleStops, penetrations, holes: scan.holes, landmarkHoles: scan.landmarks, waterPoints: water.points, waterUncovered: water.uncovered };
}

function steady(type: VehicleType, finish: WheelFinish): number {
  const car = new Vehicle('player', type, 0x888888, { variant: 0 });
  const terrain = { surfaceAt: (): WheelFinish => finish };
  for (let f = 0; f < 40 / DT; f++) car.step(DT, CONTROLS, finish === 'asphalt', 0, terrain);
  return car.speed;
}

export function steadySpeeds(): SpeedRow[] {
  return TYPES.map(type => ({ type, asphalt: steady(type, 'asphalt'), paving: steady(type, 'paving'), grass: steady(type, 'grass') }));
}

export function landmarkKinds(seed: string): string {
  const result = buildStreetRegion(seed, measure);
  return 'status' in result ? result.status : result.city.landmarks.map(l => l.kind).join(',');
}

export function modelledWithoutSolid(seed: string): Record<string, Record<string, number>> {
  const city = cityOf(seed);
  const seen = new Set<string>();
  const report: Record<string, Record<string, number>> = {};
  const box = new THREE.Box3();
  for (const p of city.parcels.placements) {
    const id = `${p.use}/${p.seed}`;
    if (seen.has(id) || PROP_USES.has(p.use)) continue;
    seen.add(id);
    const placed = materializeOrganicDistrictNative(p.use, p.seed);
    if (!placed) continue;
    const group = p.use.split('/').slice(-1)[0] ?? p.use;
    for (const part of placed.parts) {
      if (!part.geo.boundingBox) part.geo.computeBoundingBox();
      box.copy(part.geo.boundingBox!).applyMatrix4(part.matrix);
      if (box.max.y - box.min.y < 0.4 || box.min.y > 2.5 || box.max.x - box.min.x < 0.3 && box.max.z - box.min.z < 0.3) continue;
      const covered = placed.colliders.some(c => box.max.x > c.minX && box.min.x < c.maxX && box.max.z > c.minZ && box.min.z < c.maxZ);
      if (covered) continue;
      const bucket = report[group] ?? (report[group] = {});
      bucket[part.key] = (bucket[part.key] ?? 0) + 1;
      if (process.env['PROBE_DETAIL'] && group === 'yard' && !/Leaf/.test(part.key) && seen.size < 40) console.log(id, part.key, box.min.toArray().map(n => n.toFixed(1)).join(','), box.max.toArray().map(n => n.toFixed(1)).join(','), JSON.stringify(placed.colliders.map(c => [c.minX, c.maxX, c.minZ, c.maxZ].map(n => +n.toFixed(1)))));
    }
  }
  return report;
}
