import { buildStreetStreamTile, type StreetTile } from '../../src/app/models/organic-street-region';
import { buildStreetTileCity, tileOwnsNode, type StreetTileCity } from '../../src/app/models/organic-street-tile-city';
import { gridServiceAt } from '../../src/app/models/service-grid';
import { CONFIG } from '../../src/app/models/constants';
import type { StreetCollider } from '../../src/app/models/organic-street-parcels';
import { truckStickerBrand } from '../../src/app/models/collectibles';
import type { VehicleType } from '../../src/app/models/types';
import { riverSpans } from '../../src/app/models/world-bridges';
import { CITY_TILE_RADIUS, TILE_WIDTH_M, TILE_DEPTH_M, tileKind, cityBoundsM } from '../../src/app/models/world-descriptor';
import { measure } from '../../src/app/services/city/street-measure';
import { DEFAULT_STREET_SEED, streetSpawn } from '../../src/app/services/city/street-world';
import { streetServices, refineStreetService } from '../../src/app/services/city/street-services';
import { LaneAtlas } from '../../src/app/services/traffic/street/lane-atlas';
import { buildStreetTileLanes, GHOST } from '../../src/app/services/traffic/street/lane-graph';

import {
  makeTrafficSlots, sampleTrafficSlot, STREET_TRAFFIC_RADIUS as radius,
  STREET_TRAFFIC_LIMIT, type TrafficSlot, type StreetVehicle,
} from '../../src/app/services/traffic/street/traffic-timeline';

export { DEFAULT_STREET_SEED };

type Point = { x: number; z: number };
type LaneGraph = ReturnType<typeof buildStreetTileLanes>;
interface Tile { city: StreetTileCity; lanes: LaneGraph; traffic?: TrafficSlot[] }
const tiles = new Map<string, Tile | null>();
const nets = new Map<string, StreetTile>();

function cached<T>(map: Map<string, T>, limit: number, key: string, create: () => T): T {
  if (map.has(key)) {
    const value = map.get(key)!;
    map.delete(key);
    map.set(key, value);
    return value;
  }
  const value = create();
  if (map.size >= limit) map.delete(map.keys().next().value!);
  map.set(key, value);
  return value;
}

export function stickerId(type: VehicleType, livery: number): string | null {
  return truckStickerBrand(type, livery)?.id ?? null;
}

function tile(seed: string, i: number, j: number): Tile | null {
  if (!Number.isInteger(i) || !Number.isInteger(j) || Math.abs(i) > CITY_TILE_RADIUS || Math.abs(j) > CITY_TILE_RADIUS || tileKind(i, j) !== 'street-city') return null;
  return cached(tiles, 16, seed + '/' + i + ',' + j, () => {
    const network = (a: number, b: number) => cached(nets, 100, seed + '/' + a + ',' + b, () => {
      const net = buildStreetStreamTile(seed, a, b);
      if ('status' in net) throw new Error(net.reason);
      return net;
    });
    const city = buildStreetTileCity(seed, i, j, network, measure);
    if ('status' in city) return null;
    const lanes = buildStreetTileLanes(city.network, city.geometry, { seam: city.seam, border: city.borderJunctions,
      owns: node => tileOwnsNode(i, j, node), spans: riverSpans(seed, city.network, city.geometry), flyover: city.flyover });
    return { city, lanes };
  });
}

function trafficAt(seed: string, i: number, j: number): readonly TrafficSlot[] {
  const area = tile(seed, i, j);
  if (!area) return [];
  const spawn = !i && !j && !area.traffic ? streetSpawn(area.city.network) : undefined;
  return area.traffic ??= makeTrafficSlots(seed, i, j, area.lanes, spawn);
}

export function getStreetTile(seed: string, i: number, j: number): StreetTileCity | null {
  return tile(seed, i, j)?.city ?? null;
}

function buildingHit(from: Point, to: Point, collider: StreetCollider): number | null {
  const c = Math.cos(collider.yaw), s = Math.sin(collider.yaw);
  const x = from.x - collider.center.x / 100, z = from.z - collider.center.z / 100;
  const dx = to.x - from.x, dz = to.z - from.z;
  const axes = [
    [x * c - z * s, dx * c - dz * s, collider.half.x / 100],
    [x * s + z * c, dx * s + dz * c, collider.half.z / 100],
  ] as const;
  let near = 0, far = 1;
  for (const [start, delta, half] of axes) {
    if (Math.abs(delta) < 1e-8) {
      if (Math.abs(start) >= half) return null;
      continue;
    }
    const a = (-half - start) / delta, b = (half - start) / delta;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
    if (far <= near) return null;
  }
  if (near === 0 && axes.every(([start, , half]) => Math.abs(start) < half) && far < 1) return null;
  return near;
}

export function makeWorld(seed: string) {
  if (!/^[0-9a-f]{32}$/.test(seed)) throw new Error('Invalid Organic City seed');
  const center = tile(seed, 0, 0);
  if (!center) throw new Error('Organic City spawn unavailable');
  const spawn = streetSpawn(center.city.network);
  let homes: Point[] | undefined;

  function garageHomes(): Point[] {
    if (homes) return homes;
    const atlas = new LaneAtlas();
    for (const j of [0, -1, 1]) for (const i of [0, -1, 1]) {
      const neighbor = tile(seed, i, j);
      if (!neighbor) continue;
      const steps = atlas.add(i + ',' + j, neighbor.lanes);
      while (!steps.next().done) { /* lane atlas builds incrementally */ }
    }
    const [home] = streetServices(center!.city.network, atlas, spawn);
    return homes = [{ x: home!.x, z: home!.z }];
  }

  function homeForChunk(cx: number, cy: number): Point | null {
    if (!Number.isInteger(cx) || !Number.isInteger(cy) || !gridServiceAt(cx, cy, 0, 0)) return null;
    const x = cx * CONFIG.CHUNK, z = cy * CONFIG.CHUNK;
    const bounds = cityBoundsM();
    if (x < bounds.minX || x > bounds.maxX || z < bounds.minZ || z > bounds.maxZ) return null;
    const area = tile(seed, Math.round(x / TILE_WIDTH_M), Math.round(z / TILE_DEPTH_M));
    if (!area) return { x, z };
    const graph = { ...area.lanes.graph, paths: area.lanes.graph.paths.filter(p => !(area.lanes.flags[p.id]! & GHOST)) };
    const refined = refineStreetService(area.city.network, graph, x, z, area.city.flyover);
    return refined ? { x: refined.x, z: refined.z } : { x, z };
  }

  function movementFraction(from: Point, to: Point): number {
    let fraction = 1;
    const x0 = Math.min(from.x, to.x), x1 = Math.max(from.x, to.x);
    const z0 = Math.min(from.z, to.z), z1 = Math.max(from.z, to.z);
    for (let j = Math.round((z0 - 30) / TILE_DEPTH_M); j <= Math.round((z1 + 30) / TILE_DEPTH_M); j++) {
      for (let i = Math.round((x0 - 30) / TILE_WIDTH_M); i <= Math.round((x1 + 30) / TILE_WIDTH_M); i++) {
        const colliders = tile(seed, i, j)?.city.parcels.colliders ?? [];
        for (const collider of colliders) {
          const cx = collider.center.x / 100, cz = collider.center.z / 100;
          const radius = (collider.half.x + collider.half.z) / 100;
          if (cx + radius < x0 || cx - radius > x1 || cz + radius < z0 || cz - radius > z1) continue;
          const hit = buildingHit(from, to, collider);
          if (hit !== null) fraction = Math.min(fraction, hit);
        }
      }
    }
    return fraction;
  }

  function vehicle(id: string, seconds: number): StreetVehicle | null {
    if (!Number.isFinite(seconds) || !/^-?[0-4]:-?[0-4]:\d{1,5}$/.test(id)) return null;
    const [i, j, index] = id.split(':').map(Number) as [number, number, number];
    if (id !== i + ':' + j + ':' + index) return null;
    const slot = trafficAt(seed, i, j)[index];
    return slot ? sampleTrafficSlot(slot, id, seconds) : null;
  }

  function vehiclesNear(x: number, z: number, seconds: number): StreetVehicle[] {
    if (![x,z,seconds].every(Number.isFinite)) return [];
    if (Math.abs(x) > TILE_WIDTH_M * (CITY_TILE_RADIUS + 1) || Math.abs(z) > TILE_DEPTH_M * (CITY_TILE_RADIUS + 1)) return [];
    const result: StreetVehicle[] = [];
    for (let j = Math.round((z - radius) / TILE_DEPTH_M); j <= Math.round((z + radius) / TILE_DEPTH_M); j++) {
      for (let i = Math.round((x - radius) / TILE_WIDTH_M); i <= Math.round((x + radius) / TILE_WIDTH_M); i++) {
        const traffic = trafficAt(seed, i, j);
        for (const [idx, slot] of traffic.entries()) {
          const v = sampleTrafficSlot(slot, i + ':' + j + ':' + idx, seconds);
          if (v && Math.hypot(v.x - x, v.z - z) <= radius) result.push(v);
        }
      }
    }
    return result.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, STREET_TRAFFIC_LIMIT);
  }
  return { spawn, garageHomes, homeForChunk, movementFraction, vehiclesNear, vehicle };
}
