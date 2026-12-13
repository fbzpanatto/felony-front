import * as THREE from 'three';
import { CONFIG } from '../../src/app/models/constants';
import { buildStreetGeometry } from '../../src/app/models/organic-street-geometry';
import { generateStreetNetwork, type StreetNetwork } from '../../src/app/models/organic-street-network';
import { buildStreetRegion } from '../../src/app/models/organic-street-region';
import { mulberry32 } from '../../src/app/models/utils';
import { Vehicle } from '../../src/app/models/vehicle';
import type { VehicleType } from '../../src/app/models/types';
import { StreetSignals } from '../../src/app/services/city/street-signals';
import { measure, streetSpawn } from '../../src/app/services/city/street-world';
import { nearestDir } from '../../src/app/services/traffic/grid-dir';
import { TrafficSensors } from '../../src/app/services/traffic/sensors';
import { TrafficSpawner } from '../../src/app/services/traffic/spawn';
import { buildStreetLaneGraph, nearestOnPaths, type PathHit, type StreetLaneGraph } from '../../src/app/services/traffic/street/lane-graph';
import { StreetTraffic, type StreetTrafficContext } from '../../src/app/services/traffic/street/street-traffic';
import { VehiclePool } from '../../src/app/services/traffic/vehicle-pool';

export const MAIN_SEEDS = ['00000000000000000000000000000000', '12345678901234567890123456789012', 'deadbeefdeadbeefdeadbeefdeadbeef'];
export type SoakMode = 'ghost' | 'dense' | 'uturn';

export interface SoakRow {
  seed: string;
  mode: SoakMode;
  spawned: number;
  evicted: number;
  gridlocks: number;
  redStops: number;
  signals: number;
  uTurns: number;
  ringIn: number;
  ringOut: number;
  overlaps: number;
  maxCars: number;
  nan: boolean;
  hasUturn: boolean;
  hasRing: boolean;
}

const MIX: readonly VehicleType[] = ['sedan', 'sedan', 'sedan', 'hatch', 'muscle', 'pickup', 'van', 'taxi', 'bus', 'truck', 'semi'];
const VIEW_M = 45;
const GHOST_SPEED = 14;
const OVERLAP_EVERY = 6;
const BODY_SHRINK = 0.9;

function separated(a: Vehicle, b: Vehicle, ax: number, az: number): boolean {
  const extent = (v: Vehicle): number => {
    const fx = Math.sin(v.angle), fz = Math.cos(v.angle);
    return BODY_SHRINK * (v.halfLen * Math.abs(fx * ax + fz * az) + v.spec.wid * 0.5 * Math.abs(fz * ax - fx * az));
  };
  return Math.abs((b.pos.x - a.pos.x) * ax + (b.pos.y - a.pos.y) * az) > extent(a) + extent(b);
}

export function bodiesOverlap(a: Vehicle, b: Vehicle): boolean {
  for (const v of [a, b]) {
    const fx = Math.sin(v.angle), fz = Math.cos(v.angle);
    if (separated(a, b, fx, fz) || separated(a, b, fz, -fx)) return false;
  }
  return true;
}

export interface Built { readonly network: StreetNetwork; readonly graph: StreetLaneGraph; readonly spawn: { readonly x: number; readonly z: number } }

const regionGraphs = new Map<string, Built>();

function regionGraph(seed: string): Built {
  const cached = regionGraphs.get(seed);
  if (cached) return cached;
  const region = buildStreetRegion(seed, measure);
  if ('status' in region) throw new Error(`${seed}: ${region.reason}`);
  const { network, geometry } = region.city;
  const built = { network, graph: buildStreetLaneGraph(network, geometry), spawn: streetSpawn(network) };
  regionGraphs.set(seed, built);
  return built;
}

export function buildGraph(seed: string): Built {
  const generated = generateStreetNetwork(seed);
  if (generated.status !== 'ok') throw new Error(`${seed}: ${generated.status}`);
  const geometry = buildStreetGeometry(generated.network);
  if ('status' in geometry) throw new Error(`${seed}: ${geometry.reason}`);
  return { network: generated.network, graph: buildStreetLaneGraph(generated.network, geometry), spawn: streetSpawn(generated.network) };
}

export class Ghost {
  private path = 0;
  private s = 0;
  constructor(private readonly graph: StreetLaneGraph, private readonly player: Vehicle, private readonly moving: boolean, at: { readonly x: number; readonly z: number }, private readonly speed = GHOST_SPEED) {
    const hit: PathHit = { path: 0, s: 0, dist: 0, seg: 0 };
    nearestOnPaths(graph, at.x, at.z, true, 400, 0, 0, hit);
    this.path = hit.path;
    this.s = hit.s;
    this.place();
  }

  get pathId(): number { return this.path; }

  advance(dt: number): void {
    if (!this.moving) return;
    this.s += this.speed * dt;
    for (let p = this.graph.paths[this.path]!; this.s >= p.length; p = this.graph.paths[this.path]!) {
      this.s -= p.length;
      const pick = p.prefer.length ? p.prefer[Math.floor(Math.random() * p.prefer.length)]! : this.restart();
      this.path = pick;
    }
    this.place();
  }

  private restart(): number {
    const lanes = this.graph.paths.filter(p => p.kind === 'lane' && !p.deadBound);
    return lanes[Math.floor(Math.random() * lanes.length)]!.id;
  }

  private place(): void {
    const p = this.graph.paths[this.path]!;
    let k = 0;
    while (k < p.xs.length - 2 && p.cum[k + 1]! < this.s) k++;
    const u = (this.s - p.cum[k]!) / (p.cum[k + 1]! - p.cum[k]!);
    this.player.pos.set(p.xs[k]! + (p.xs[k + 1]! - p.xs[k]!) * u, p.zs[k]! + (p.zs[k + 1]! - p.zs[k]!) * u);
    const speed = this.moving ? this.speed : 0;
    this.player.vel.set(p.fx[k]! * speed, p.fz[k]! * speed);
    this.player.angle = p.angle[k]!;
  }
}

export type SoakProbe = (traffic: StreetTraffic, cars: readonly Vehicle[], frame: number, ctx: StreetTrafficContext) => void;

export interface ProbeDrive {
  place(frame: number): void;
  inView(x: number, z: number, margin: number): boolean;
  measure(traffic: StreetTraffic, cars: readonly Vehicle[], frame: number, updateMs: number): void;
}
export type PrepareDrive = (world: Built, player: Vehicle) => ProbeDrive;

export function soakRun(seed: string, mode: SoakMode, seconds: number, probe?: SoakProbe, signalsEnabled = true, region = false, prepareDrive?: PrepareDrive, ghostSpeed?: number): SoakRow {
  const { graph, network, spawn } = region ? regionGraph(seed) : buildGraph(seed);
  const realRandom = Math.random;
  const rng = mulberry32(parseInt(seed.slice(0, 8), 16) ^ (mode === 'ghost' ? 0x9e37 : 0x7f4a));
  Math.random = rng;
  try {
    const signals = signalsEnabled ? new StreetSignals(graph, network) : undefined;
    const scene = new THREE.Scene();
    const cars: Vehicle[] = [];
    const pool = new VehiclePool();
    const player = new Vehicle('player', 'sedan', 0x888888, {} as never);
    const factory = {
      randomTrafficType: (): VehicleType => MIX[Math.floor(rng() * MIX.length)]!,
      colorFor: (): number => 0x888888,
      variantFor: (): number => 0,
      createMesh: (t: Vehicle): void => { t.mesh = new THREE.Group(); },
      createTrailerMesh: (t: Vehicle): void => { t.mesh = new THREE.Group(); },
      lampMatTail: null,
      lampMatBrake: null,
    };
    const spawner = new TrafficSpawner(factory as never, pool, cars);
    spawner.setScene(scene);
    const drive = prepareDrive?.({ graph, network, spawn }, player);
    const graphics = {
      spawnCamera: true,
      inView: drive?.inView ?? ((x: number, z: number, margin: number): boolean =>
        (x - player.pos.x) ** 2 + (z - player.pos.y) ** 2 < (VIEW_M + margin - 12) ** 2),
      sparks: (): void => undefined,
      explosion: (): void => undefined,
    };
    const inView = (x: number, z: number): boolean => graphics.inView(x, z, 12);
    const traffic = new StreetTraffic({
      graph, signals, spawner, pool, cars, sensors: new TrafficSensors({ isOnRoad: () => true }),
      graphics: graphics as never, vehicleFactory: factory as never,
      city: { collideBuildings: () => null } as never, audio: { explosion: () => undefined, horn: () => undefined } as never, scene, inView,
    });
    const ctx = {
      player, time: 0, heat: 0, isActiveVehicle: () => true,
      forEachVehicle: (x, z, cb, radius = 24) => {
        for (const v of cars) if ((v.pos.x - x) ** 2 + (v.pos.y - z) ** 2 <= radius * radius) cb(v);
      },
      forEachVehicleInto: (x, z, out, radius = 24) => {
        for (const v of cars) if ((v.pos.x - x) ** 2 + (v.pos.y - z) ** 2 <= radius * radius) out.push(v);
      },
    } satisfies StreetTrafficContext;
    const ghost = drive || mode === 'uturn' ? null : new Ghost(graph, player, mode === 'ghost', mode === 'ghost' && !region ? { x: 0, z: 0 } : spawn, ghostSpeed);
    drive?.place(0);
    if (mode === 'uturn') {
      const lane = graph.paths.find(path => path.kind === 'lane' && graph.paths[path.succ[0]!]?.kind === 'uturn');
      if (!lane) throw new Error(`${seed}: no approach to U-turn`);
      const k = lane.fx.length - 1;
      const x = (lane.xs[k]! + lane.xs[k + 1]!) / 2, z = (lane.zs[k]! + lane.zs[k + 1]!) / 2;
      player.pos.set(x - 25 * lane.fz[k]!, z + 25 * lane.fx[k]!);
      spawner.makeCar(x, z, nearestDir(lane.fx[k]!, lane.fz[k]!), inView, lane.angle[k]!, 'sedan');
    } else {
      traffic.initialSpawn(player, inView);
    }
    const pairs = new Set<string>();
    let maxCars = 0, nan = false;
    const frames = Math.round(seconds / CONFIG.FIXED_DT);
    for (let f = 0; f < frames; f++) {
      ctx.time = f * CONFIG.FIXED_DT;
      signals?.advance(ctx.time);
      if (drive) drive.place(f);
      else ghost?.advance(CONFIG.FIXED_DT);
      const start = drive ? performance.now() : 0;
      traffic.update(CONFIG.FIXED_DT, ctx, mode === 'uturn' ? 0 : CONFIG.MAX_TRAFFIC, CONFIG.TRAFFIC_SPAWN_RATE);
      drive?.measure(traffic, cars, f, performance.now() - start);
      maxCars = Math.max(maxCars, cars.length);
      probe?.(traffic, cars, f, ctx);
      if (f % OVERLAP_EVERY !== 0) continue;
      for (let i = 0; i < cars.length; i++) {
        const a = cars[i]!;
        if (!Number.isFinite(a.pos.x + a.pos.y + a.speed + a.angle)) nan = true;
        for (let j = i + 1; j < cars.length; j++) {
          const b = cars[j]!;
          if (a.trailer === b || b.trailer === a) continue;
          if (bodiesOverlap(a, b)) pairs.add(a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`);
        }
      }
    }
    const { stats } = traffic;
    return {
      seed, mode, ...stats, signals: signals?.junctionCount ?? 0, overlaps: pairs.size, maxCars, nan,
      hasUturn: graph.paths.some(p => p.kind === 'uturn'), hasRing: graph.paths.some(p => p.ring !== null),
    };
  } finally {
    Math.random = realRandom;
  }
}
