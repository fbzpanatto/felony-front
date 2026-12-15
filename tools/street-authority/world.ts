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
import { buildStreetTileLanes, GHOST, type StreetTileLanes } from '../../src/app/services/traffic/street/lane-graph';
import { CAMPOS_HOME, camposRespawn } from '../../src/app/services/places/campos-town/town-services';
import { CAMPOS_LANE_KEY, CAMPOS_TRAFFIC, townLanes } from '../../src/app/services/places/campos-town/town-lanes';
import { loadTown } from '../../src/app/services/places/campos-town/town-loader';
import { pursuitSteps } from '../../src/app/services/places/campos-town/town-pursuit';
import { WORKS_HALF_WIDTH, WORKS_Z } from '../../src/app/services/places/sp070/sp070-closure';
import { loadCorridor } from '../../src/app/services/places/taubate/corridor';
import { sp070LanesSteps, type Sp070Lanes } from '../../src/app/services/places/sp070/sp070-lanes';
import { assembleSp070, buildCarriageway, runToEnd, sp070ExitX } from '../../src/app/services/places/sp070/sp070-road';

import { firstTrafficStation, populationSpacing, trafficAppearance, type TrafficObservation } from '../../src/app/services/traffic/street/traffic-identity';
import { nearestOnPaths, placePath } from '../../src/app/services/traffic/street/lane-graph';

import { HITCH_LIMIT } from '../../src/app/services/traffic/trailer';
import { SEMI_FIFTH_Z, SEMI_KINGPIN_Z, SEMI_TRAILER_LEN } from '../../src/app/services/vehicles/stylized/semi/rig';

export { DEFAULT_STREET_SEED };

type Point = { x: number; z: number };
type LaneGraph = ReturnType<typeof buildStreetTileLanes>;
interface Tile { city: StreetTileCity; lanes: LaneGraph }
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

let town: StreetTileLanes | undefined;
let place: Sp070Lanes | null = null;
const placeTiles = new Map<string, StreetTileLanes | null>();

export async function loadPlaces(seed: string): Promise<void> {
  if (CAMPOS_TRAFFIC) {
    const graph = runToEnd(pursuitSteps(await loadTown()));
    town = townLanes(graph.traffic);
  }
  const exitX = sp070ExitX(seed);
  const pack = await loadCorridor();
  const west = runToEnd(buildCarriageway(pack, 'w', exitX, pack.heightAt));
  const east = runToEnd(buildCarriageway(pack, 'e', exitX, (x, z) => west.terrainHeight(x, z)));
  place = runToEnd(sp070LanesSteps(runToEnd(assembleSp070(pack, east, west, exitX)), []));
}

function lanesAt(seed: string, i: number, j: number): StreetTileLanes | null {
  const city = tile(seed, i, j);
  if (city) return city.lanes;
  if (!place?.has(i, j)) return null;
  const key = i + ',' + j;
  if (!placeTiles.has(key)) placeTiles.set(key, runToEnd(place.tile(i, j)));
  return placeTiles.get(key)!;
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

export function makeWorld(seed: string, campos = true) {
  if (!/^[0-9a-f]{32}$/.test(seed)) throw new Error('Invalid Organic City seed');
  const center = campos ? null : tile(seed, 0, 0);
  if (!campos && !center) throw new Error('Organic City spawn unavailable');
  const spawn = center ? streetSpawn(center.city.network) : { x: CAMPOS_HOME.x, y: CAMPOS_HOME.y, z: CAMPOS_HOME.z, angle: CAMPOS_HOME.yaw };
  let homes: Point[] | undefined;

  function garageHomes(): Point[] {
    if (campos) return [spawn];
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

  function homeForChunk(cx: number, cy: number): (Point & { y?: number }) | null {
    if (campos) {
      const spot = camposRespawn({ cx, cy });
      return spot ? { x: spot.x, y: spot.y, z: spot.z } : null;
    }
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
    if (campos && z0 < WORKS_Z && z1 >= WORKS_Z) {
      const t = (WORKS_Z - from.z) / (to.z - from.z);
      if (Math.abs(from.x + t * (to.x - from.x) - sp070ExitX(seed)) <= WORKS_HALF_WIDTH) return t;
    }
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

  function validateTraffic(actor: Point, seconds: number, observations: readonly TrafficObservation[],
    previous: readonly (TrafficObservation & { time: number; firstSeen: number })[]) {
    const known = new Map(previous.map(car => [car.id, car]));
    const accepted = [];
    const seen = new Set<string>();
    for (const car of observations) {
      if (seen.has(car.id) || Math.hypot(car.x - actor.x, car.z - actor.z) > 260) continue;
      seen.add(car.id);
      if (!/^-?\d{1,3}:-?\d{1,3}:\d{1,5}:\d{1,3}$/.test(car.id)) continue;
      const [i, j, lane, bin] = car.id.split(':').map(Number) as [number, number, number, number];
      if ([i, j, lane, bin].join(':') !== car.id) continue;
      const nearby = Math.abs(i - Math.round(actor.x / TILE_WIDTH_M)) <= 1 && Math.abs(j - Math.round(actor.z / TILE_DEPTH_M)) <= 1;
      const urban = [i, j].join(',') === CAMPOS_LANE_KEY;
      if (urban && (!campos || !CAMPOS_TRAFFIC)) continue;
      if (!urban && (campos || !nearby) && !place?.has(i, j)) continue;
      const source = urban ? town : lanesAt(seed, i, j);
      const path = source?.graph.paths[lane];
      if (!source || !path || path.kind !== 'lane' || source.flags[lane]! & GHOST) continue;
      if (campos && !urban && !placePath(path)) continue;
      const spacing = populationSpacing(path.rank);
      const station = bin * spacing + firstTrafficStation(seed, [i, j, lane].join(':'), path.rank);
      if (station >= path.length) continue;
      const appearance = trafficAppearance(seed, car.id);
      const maxSpeed = CONFIG.VEHICLES[appearance.type].maxSpeed;
      if (car.speed > maxSpeed + 8) continue;
      const last = known.get(car.id);
      if (last) {
        const dt = seconds - last.time;
        if (dt < 0 || Math.hypot(car.x - last.x, car.z - last.z) > Math.min(260, dt * (maxSpeed + 8)) + 3) continue;
      } else {
        let k = 0;
        while (k + 1 < path.cum.length - 1 && path.cum[k + 1]! < station) k++;
        const offset = station - path.cum[k]!;
        const x = path.xs[k]! + offset * path.fx[k]!, z = path.zs[k]! + offset * path.fz[k]!;
        if (Math.hypot(car.x - x, car.z - z) > spacing + maxSpeed * Math.min(seconds, 60) + 3) continue;
      }
      const area = urban ? town : lanesAt(seed, Math.round(car.x / TILE_WIDTH_M), Math.round(car.z / TILE_DEPTH_M));
      const hit = { path: 0, seg: 0, s: 0, dist: 0 };
      if (!area || !nearestOnPaths(area.graph, car.x, car.z, false, 8,
        Math.sin(car.angle), Math.cos(car.angle), hit, car.y)) continue;
      const road = area.graph.paths[hit.path]!;
      if (urban && path.id !== road.id && !last && !path.succ.includes(road.id)) continue;
      if (!urban && !nearby && (!placePath(path) || !placePath(road) || (!last && path.edgeId !== road.edgeId))) continue;
      const k = hit.seg, offset = hit.s - road.cum[k]!;
      const laneY = road.ys[k]! + (road.ys[k + 1]! - road.ys[k]!) * offset / (road.cum[k + 1]! - road.cum[k]! || 1);
      if (Math.abs(car.y - laneY) > 1.5) continue;
      if (last && Math.abs(last.y - laneY) > (seconds - last.time) * 8 + 1) continue;
      let trailer;
      if (appearance.type === 'semi' && car.trailerAngle !== undefined) {
        const angle = car.trailerAngle;
        const delta = angle - car.angle;
        if (Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) <= HITCH_LIMIT + 0.001) {
          trailer = {
            x: car.x + Math.sin(car.angle) * SEMI_FIFTH_Z - Math.sin(angle) * SEMI_KINGPIN_Z,
            z: car.z + Math.cos(car.angle) * SEMI_FIFTH_Z - Math.cos(angle) * SEMI_KINGPIN_Z,
            angle, halfLength: SEMI_TRAILER_LEN / 2,
          };
        }
      }
      accepted.push({ ...car, trailer, y: laneY, type: appearance.type, livery: appearance.livery ?? -1,
        time: seconds, firstSeen: last?.firstSeen ?? seconds });
    }
    return accepted;
  }
  return { spawn, garageHomes, homeForChunk, movementFraction, validateTraffic };
}
