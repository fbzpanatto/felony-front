import * as fs from 'fs';
import * as v8 from 'v8';
import * as THREE from 'three';
import { CONFIG } from '../../src/app/models/constants';
import { escalationFor } from '../../src/app/models/escalation';
import { mulberry32 } from '../../src/app/models/utils';
import { Vehicle } from '../../src/app/models/vehicle';
import type { VehicleType } from '../../src/app/models/types';
import type { StreetNetwork } from '../../src/app/models/organic-street-network';
import { buildStreetStreamTile, type StreetTile } from '../../src/app/models/organic-street-region';
import { buildStreetTileCity, newStreetTileCityMemo, tileOwnsNode, type StreetTileCity } from '../../src/app/models/organic-street-tile-city';
import { riverSpans } from '../../src/app/models/world-bridges';
import { TILE_DEPTH_M, TILE_WIDTH_M } from '../../src/app/models/world-descriptor';
import { StreetSignals } from '../../src/app/services/city/street-signals';
import { StreetSignalsHub } from '../../src/app/services/city/street-signals-hub';
import { measure, streetSpawn } from '../../src/app/services/city/street-world';
import type { PoliceContext } from '../../src/app/services/police/model';
import { StreetPolice } from '../../src/app/services/police/street/street-police';
import { TrafficSensors } from '../../src/app/services/traffic/sensors';
import { TrafficSpawner } from '../../src/app/services/traffic/spawn';
import { LaneAtlas } from '../../src/app/services/traffic/street/lane-atlas';
import { buildStreetTileLanes, type StreetTileLanes } from '../../src/app/services/traffic/street/lane-graph';
import { StreetTraffic, type StreetTrafficContext } from '../../src/app/services/traffic/street/street-traffic';
import { VehiclePool } from '../../src/app/services/traffic/vehicle-pool';
import { DensityProbe, type DensityOpts } from './density-probe';
export { hoursOfRush } from './density-probe';
import { bodiesOverlap, Ghost } from './soak-harness';

export const STREAM_SEED = process.env['STREAM_SEED'] ?? '12345678901234567890123456789012';
const RADIUS = 2;
const VIEW_M = 45;
const GHOST_SPEED = 14;
const OVERLAP_EVERY = 6;
const FLYOVER_SPAWN_M = 130;
const HEAT = 3;
const MIX: readonly VehicleType[] = ['sedan', 'sedan', 'sedan', 'hatch', 'muscle', 'pickup', 'van', 'taxi', 'bus', 'truck', 'semi'];

interface TileData { readonly i: number; readonly j: number; readonly key: string; readonly lanes: StreetTileLanes; readonly network: StreetNetwork }
interface Gate { compared: number; mismatched: number; edges: number; edgeBad: number; nodes: number; nodeBad: number }
interface Corpus { readonly tiles: TileData[]; readonly spawn: { x: number; z: number; angle: number }; readonly gate: Gate; readonly buildMs: number }

export interface StreamRow {
  moving: boolean;
  spawned: number;
  evicted: number;
  gridlocks: number;
  redStops: number;
  overlaps: number;
  deckCars: number;
  deckSamples: number;
  deckMaxY: number;
  maxCars: number;
  nan: boolean;
  stitchMisses: number;
  unstitchedPorts: number;
  droppedInView: number;
  adds: number;
  removes: number;
  version: number;
  maxStepMs: Record<string, number>;
  avgStepMs: Record<string, number>;
  maxActivationStepMs: number;
  tilesCrossed: number;
  copsSpawned: number;
  maxCops: number;
  chaseSeconds: number;
  gate: Gate;
}

function withSeam(city: StreetTileCity): StreetNetwork {
  const have = new Set(city.network.nodes.map(node => node.id));
  return { ...city.network, nodes: [...city.network.nodes, ...city.seam.nodes.filter(node => !have.has(node.id))], edges: [...city.network.edges, ...city.seam.edges] };
}

function corpusOf(seed: string, cacheFile: string): Corpus {
  if (fs.existsSync(cacheFile)) return v8.deserialize(fs.readFileSync(cacheFile)) as Corpus;
  const started = performance.now();
  const bases = new Map<string, StreetTile>();
  const nets = (i: number, j: number): StreetTile => {
    const key = `${i},${j}`;
    if (!bases.has(key)) bases.set(key, buildStreetStreamTile(seed, i, j) as StreetTile);
    return bases.get(key)!;
  };
  const memo = newStreetTileCityMemo();
  const cities: StreetTileCity[] = [];
  const tiles: TileData[] = [];
  for (let j = -RADIUS; j <= RADIUS; j++) for (let i = -RADIUS; i <= RADIUS; i++) {
    const city = buildStreetTileCity(seed, i, j, nets, measure, memo);
    if ('status' in city) throw new Error(`tile ${i},${j}: ${city.reason}`);
    cities.push(city);
    const lanes = buildStreetTileLanes(city.network, city.geometry, { seam: city.seam, border: city.borderJunctions, owns: node => tileOwnsNode(i, j, node), spans: riverSpans(seed, city.network, city.geometry), flyover: city.flyover });
    tiles.push({ i, j, key: `${i},${j}`, lanes, network: withSeam(city) });
  }
  const gate: Gate = { compared: 0, mismatched: 0, edges: 0, edgeBad: 0, nodes: 0, nodeBad: 0 };
  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
  for (const city of cities) {
    for (const copy of city.borderJunctions) {
      const owner = cities.find(other => other !== city && other.geometry.junctions.some(junction => junction.id === copy.id));
      if (!owner) continue;
      gate.compared++;
      if (!same(owner.geometry.junctions.find(junction => junction.id === copy.id), copy)) gate.mismatched++;
    }
    for (const ghost of city.seam.edges) {
      const owner = cities.find(other => other !== city && other.network.edges.some(edge => edge.id === ghost.id));
      if (!owner) continue;
      gate.edges++;
      if (!same(owner.network.edges.find(edge => edge.id === ghost.id), ghost)) gate.edgeBad++;
    }
    for (const far of city.seam.nodes) {
      const owner = cities.find(other => other !== city && other.network.nodes.some(node => node.id === far.id));
      if (!owner) continue;
      gate.nodes++;
      if (!same(owner.network.nodes.find(node => node.id === far.id), far)) gate.nodeBad++;
    }
  }
  const home = cities.find(city => city.i === 0 && city.j === 0)!;
  const flown = cities.find(city => city.flyover)?.flyover;
  const spawn = flown ? { x: flown.cx - flown.dx * FLYOVER_SPAWN_M, z: flown.cz - flown.dz * FLYOVER_SPAWN_M, angle: Math.atan2(flown.dx, flown.dz) } : streetSpawn(home.network);
  const corpus: Corpus = { tiles, spawn, gate, buildMs: performance.now() - started };
  fs.writeFileSync(cacheFile, v8.serialize(corpus));
  return corpus;
}

const groundStub = { y: 0, isRoad: false, sample: (): boolean => false };

function drain(steps: Generator<void, void, void>, step: { max: number }): void {
  for (;;) {
    const t0 = performance.now();
    const next = steps.next();
    step.max = Math.max(step.max, performance.now() - t0);
    if (next.done) return;
  }
}

function dumpIds(file: string, seed: string, seconds: number, player: Vehicle, cars: readonly Vehicle[]): void {
  const observed = cars.filter(c => c.streetId && !c.isTrailer)
    .map(c => ({ id: c.streetId!, x: c.pos.x, y: c.roadY, z: c.pos.y, angle: c.angle, speed: Math.abs(c.speed) }));
  fs.writeFileSync(file, JSON.stringify({ seed, actor: { x: player.pos.x, z: player.pos.y }, seconds, cars: observed }, null, 2) + '\n');
}

export function streamSoak(seed: string, seconds: number, moving: boolean, cacheFile: string, density?: DensityOpts): StreamRow {
  const corpus = corpusOf(seed, cacheFile);
  const activeRadius = moving ? 1 : RADIUS;
  const dropRadius = activeRadius + 1;
  const atlas = new LaneAtlas();
  const hub = new StreetSignalsHub(atlas, groundStub);
  const active = new Set<string>();
  const step = { max: 0 };
  const counts = { adds: 0, removes: 0, crossed: 0 };
  const addTile = (tile: TileData): void => {
    drain(atlas.add(tile.key, tile.lanes), step);
    const slab = atlas.slabs.find(candidate => candidate.key === tile.key)!;
    const t0 = performance.now();
    const signals = new StreetSignals(tile.lanes.graph, tile.network);
    atlas.record('signals', t0);
    drain(hub.add(slab, signals), step);
    active.add(tile.key);
    counts.adds++;
  };
  const removeTile = (tile: TileData): void => {
    const slab = atlas.slabs.find(candidate => candidate.key === tile.key);
    if (slab) hub.remove(slab);
    drain(atlas.remove(tile.key), step);
    active.delete(tile.key);
    counts.removes++;
  };
  const manage = (x: number, z: number): void => {
    const ci = Math.round(x / TILE_WIDTH_M), cj = Math.round(z / TILE_DEPTH_M);
    for (const tile of corpus.tiles) {
      const d = Math.max(Math.abs(tile.i - ci), Math.abs(tile.j - cj));
      if (d <= activeRadius && !active.has(tile.key)) addTile(tile);
      else if (d >= dropRadius && active.has(tile.key)) removeTile(tile);
    }
  };
  for (const tile of corpus.tiles) if (Math.abs(tile.i) <= activeRadius && Math.abs(tile.j) <= activeRadius) addTile(tile);

  const realRandom = Math.random;
  const rng = mulberry32(parseInt(seed.slice(0, 8), 16) ^ (moving ? 0x9e37 : 0x7f4a));
  Math.random = rng;
  try {
    const scene = new THREE.Scene();
    const cars: Vehicle[] = [];
    const cops: Vehicle[] = [];
    const copPool: Vehicle[] = [];
    const pool = new VehiclePool();
    const player = new Vehicle('player', 'sedan', 0x888888, {} as never);
    const factory = {
      randomTrafficType: (): VehicleType => MIX[Math.floor(rng() * MIX.length)]!,
      colorFor: (): number => 0x888888, variantFor: (): number => 0,
      createMesh: (t: Vehicle): void => { t.mesh = new THREE.Group(); },
      createTrailerMesh: (t: Vehicle): void => { t.mesh = new THREE.Group(); },
      lampMatTail: null, lampMatBrake: null,
    };
    const spawner = new TrafficSpawner(factory as never, pool, cars);
    spawner.setScene(scene);
    const near = (v: { pos: { x: number; y: number } }, x: number, z: number, r: number): boolean => (v.pos.x - x) ** 2 + (v.pos.y - z) ** 2 <= r * r;
    const graphics = {
      spawnCamera: true,
      inView: (x: number, z: number, margin: number): boolean => (x - player.pos.x) ** 2 + (z - player.pos.y) ** 2 < (VIEW_M + margin - 12) ** 2,
      sparks: (): void => undefined, explosion: (): void => undefined, fxY: 0, engineSmoke: (): void => undefined,
    };
    const inView = (x: number, z: number): boolean => graphics.inView(x, z, 12);
    const traffic = new StreetTraffic({
      seed: density ? seed : undefined, graph: atlas, signals: hub, spawner, pool, cars, sensors: new TrafficSensors({ isOnRoad: () => true }),
      graphics: graphics as never, vehicleFactory: factory as never,
      city: { collideBuildings: () => null } as never, audio: { explosion: () => undefined, horn: () => undefined } as never, scene, inView,
    });
    const ctx = {
      player, time: 0, heat: density?.heat ?? HEAT, isActiveVehicle: (v: Vehicle): boolean => v === player,
      forEachVehicle: (x, z, cb, radius = 24) => {
        for (const v of cars) if (near(v, x, z, radius)) cb(v);
        for (const v of cops) if (near(v, x, z, radius)) cb(v);
      },
      forEachVehicleInto: (x, z, out, radius = 24) => {
        for (const v of cars) if (near(v, x, z, radius)) out.push(v);
        for (const v of cops) if (near(v, x, z, radius)) out.push(v);
      },
    } satisfies StreetTrafficContext;
    const policeCtx: PoliceContext = { player, heat: density?.heat ?? HEAT, time: 0, playerBaseTop: 38, patrol: true, onFoot: false, forEachVehicleInto: ctx.forEachVehicleInto };
    const police = new StreetPolice({
      graph: atlas, signals: hub, cops, pool: copPool,
      city: { isOnRoad: () => true, collideBuildings: () => null, collideSignals: () => null, smashProps: () => 0,
        wheelSurface: () => ({ y: 0, grass: false, finish: 'asphalt' }) },
      graphics: graphics as never, audio: { explosion: () => undefined },
      vehicleFactory: { createMesh: (t: Vehicle) => { t.mesh = new THREE.Group(); }, lampMatTail: null, lampMatBrake: null } as never,
      hidden: (x, z) => !near(player, x, z, VIEW_M), scene, esc: () => escalationFor(density?.wave ?? 1),
    });
    const ghost = new Ghost(atlas, player, moving, corpus.spawn, GHOST_SPEED);
    traffic.initialSpawn(player, inView);
    const probe = density ? new DensityProbe(traffic, player, cars, cops, density) : null;
    const logEvery = Math.round(5 / CONFIG.FIXED_DT);
    const pairs = new Set<string>();
    const deckIds = new Set<string>();
    let deckSamples = 0, deckMaxY = 0;
    let maxCars = 0, maxCops = 0, nan = false, chase = 0;
    let lastTile = '';
    const frames = Math.round(seconds / CONFIG.FIXED_DT);
    for (let f = 0; f < frames; f++) {
      ctx.time = policeCtx.time = f * CONFIG.FIXED_DT;
      hub.advance(ctx.time);
      ghost.advance(CONFIG.FIXED_DT);
      const here = `${Math.round(player.pos.x / TILE_WIDTH_M)},${Math.round(player.pos.y / TILE_DEPTH_M)}`;
      if (here !== lastTile) {
        if (lastTile) counts.crossed++;
        lastTile = here;
        manage(player.pos.x, player.pos.y);
      }
      const plan = probe?.budgetFor();
      const t0 = probe ? performance.now() : 0;
      traffic.update(CONFIG.FIXED_DT, ctx, plan?.budget ?? CONFIG.MAX_TRAFFIC, plan?.spawnRate ?? CONFIG.TRAFFIC_SPAWN_RATE);
      const updateMs = probe ? performance.now() - t0 : 0;
      police.update(CONFIG.FIXED_DT, policeCtx);
      if (probe && plan) {
        probe.afterUpdate(plan.budget, updateMs);
        if ((f + 1) % logEvery === 0) console.log(probe.log((f + 1) * CONFIG.FIXED_DT, plan.budget, plan.rush));
        if (f === frames - 1) console.log(probe.log(seconds, plan.budget, plan.rush, true) + ` maxBound=${probe.maxBound}`);
        if (f === frames - 1 && process.env['STREAM_DUMP_IDS']) dumpIds(process.env['STREAM_DUMP_IDS'], seed, seconds, player, cars);
      }
      maxCars = Math.max(maxCars, cars.length);
      maxCops = Math.max(maxCops, cops.length);
      if (police.leadState === 'chase') chase += CONFIG.FIXED_DT;
      if (f % OVERLAP_EVERY !== 0) continue;
      for (let i = 0; i < cars.length; i++) {
        const a = cars[i]!;
        if (!Number.isFinite(a.pos.x + a.pos.y + a.speed + a.angle)) nan = true;
        if (a.deckLevel === 1) { deckIds.add(a.id); deckSamples++; deckMaxY = Math.max(deckMaxY, a.roadY); }
        for (let j = i + 1; j < cars.length; j++) {
          const b = cars[j]!;
          if (a.trailer === b || b.trailer === a || a.deckLevel !== b.deckLevel) continue;
          if (bodiesOverlap(a, b)) pairs.add(a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`);
        }
      }
    }
    const { stats } = traffic;
    return {
      moving, spawned: stats.spawned, evicted: stats.evicted, gridlocks: stats.gridlocks, redStops: stats.redStops, overlaps: pairs.size, deckCars: deckIds.size, deckSamples, deckMaxY, maxCars, nan,
      stitchMisses: atlas.stats.stitchMisses, unstitchedPorts: atlas.stats.unstitchedPorts, droppedInView: atlas.counters.droppedInView,
      adds: counts.adds, removes: counts.removes, version: atlas.version, maxStepMs: { ...atlas.stats.maxMs }, avgStepMs: { ...atlas.stats.avgMs }, maxActivationStepMs: step.max,
      tilesCrossed: counts.crossed, copsSpawned: police.stats.spawned, maxCops, chaseSeconds: chase, gate: corpus.gate,
    };
  } finally {
    Math.random = realRandom;
  }
}
