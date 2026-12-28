import { reachableTownLane } from './town-route';
import { minimumRadius } from '../../src/app/services/places/campos-town/town-clearance';
import { STREET_CONFIG } from '../../src/app/models/street-config';
import { SEMI_BRAND_IDS, stickerBrandIndex } from '../../src/app/models/traffic-brands';
import type { VehicleType } from '../../src/app/models/types';
import { TILE_WIDTH_M, TILE_DEPTH_M } from '../../src/app/models/world-descriptor';
import { DEFAULT_STREET_SEED } from '../../src/app/services/city/world-seed';
import { GHOST, nearestOnPaths, placePath, type StreetTileLanes } from '../../src/app/services/traffic/street/lane-graph';
import { CAMPOS_HOME, camposRespawn } from '../../src/app/services/places/campos-town/town-services';
import { CAMPOS_LANE_KEY, CAMPOS_TRAFFIC, townLanes } from '../../src/app/services/places/campos-town/town-lanes';
import { loadTown } from '../../src/app/services/places/campos-town/town-loader';
import { pursuitSteps } from '../../src/app/services/places/campos-town/town-pursuit';
import type { TownWorld } from '../../src/app/services/places/campos-town/town-world';
import { SAO_PAULO_LANE_KEY } from '../../src/app/services/places/sao-paulo/sao-paulo-lanes';
import { saoPauloPorts } from '../../src/app/services/places/sao-paulo/sao-paulo-portal';
import { loadSaoPaulo, saoPauloTrafficSteps } from '../../src/app/services/places/sao-paulo/sao-paulo-world';
import { loadCorridor } from '../../src/app/services/places/taubate/corridor';
import { sp070LanesSteps, type Sp070Lanes } from '../../src/app/services/places/sp070/sp070-lanes';
import { assembleSp070, buildCarriageway, runToEnd, sp070ExitX } from '../../src/app/services/places/sp070/sp070-road';

import { firstTrafficStation, populationSpacing, trafficAppearance, type TrafficObservation } from '../../src/app/services/traffic/street/traffic-identity';

import { supportAxles } from '../../src/app/services/places/real-road/axle-support';
import { HITCH_LIMIT, SEMI_FIFTH_Z, SEMI_KINGPIN_Z, SEMI_TRAILER_AXLE_Z, SEMI_TRAILER_LEN } from '../../src/app/models/trailer-dimensions';

export { DEFAULT_STREET_SEED };
const version = '__STREET_WORLD_VERSION__';

type Point = { x: number; z: number };

type Bounds = readonly [centerXcm: number, centerZcm: number, halfXcm: number, halfZcm: number, yaw: number];
declare const COLLISION_BOUNDS: { seed: string; tiles: Readonly<Record<string, readonly Bounds[]>> };

export function stickerId(type: VehicleType, livery: number): string | null {
  const index = stickerBrandIndex(type, livery);
  return index === undefined ? null : SEMI_BRAND_IDS[index] ?? null;
}

type Ground = { groundY(x: number, z: number): number | null; atHeight?(roadY: number): void };
type Urban = { lanes: StreetTileLanes; ground: Ground };
export const urbanLanes = new Map<string, Urban>();
let highwayGround: Ground | undefined;
let place: Sp070Lanes | null = null;
const placeTiles = new Map<string, StreetTileLanes | null>();

/** The authority draws no decks, so a bridge or tunnel takes the height of its own street, never the terrain's. */
export function deckGround(city: TownWorld): Ground {
  const { x: ox, y: oy, z: oz } = city.origin;
  let roadY = 0;
  return {
    atHeight(y) {
      roadY = y;
      city.atHeight(y);
    },
    groundY(x, z) {
      const s = city.streetAt(x, roadY, z);
      if (!s?.road.level) return city.groundY(x, z);
      const t = Math.min(1, Math.max(0, ((x - ox - s.x) * s.dx + (z - oz - s.z) * s.dz) * s.invLengthSq));
      return oy + s.y + t * s.dy;
    },
  };
}

export async function loadPlaces(seed: string): Promise<void> {
  if (CAMPOS_TRAFFIC) {
    const world = await loadTown();
    urbanLanes.set(CAMPOS_LANE_KEY, { lanes: townLanes(runToEnd(pursuitSteps(world)).traffic), ground: world });
  }
  const saoPaulo = await loadSaoPaulo();
  urbanLanes.set(SAO_PAULO_LANE_KEY, { lanes: runToEnd(saoPauloTrafficSteps(saoPaulo)), ground: deckGround(saoPaulo) });
  const exitX = sp070ExitX(seed);
  const pack = await loadCorridor();
  const west = runToEnd(buildCarriageway(pack, 'w', exitX, pack.heightAt));
  const east = runToEnd(buildCarriageway(pack, 'e', exitX, (x, z) => west.terrainHeight(x, z)));
  const highway = runToEnd(assembleSp070(pack, east, west, exitX));
  highwayGround = highway;
  place = runToEnd(sp070LanesSteps(highway, saoPauloPorts()));
}

function lanesAt(i: number, j: number): StreetTileLanes | null {
  if (!place?.has(i, j)) return null;
  const key = i + ',' + j;
  if (!placeTiles.has(key)) placeTiles.set(key, runToEnd(place.tile(i, j)));
  return placeTiles.get(key)!;
}

function buildingHit(from: Point, to: Point, [cx, cz, hx, hz, yaw]: Bounds): number | null {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const x = from.x - cx / 100, z = from.z - cz / 100;
  const dx = to.x - from.x, dz = to.z - from.z;
  const axes = [
    [x * c - z * s, dx * c - dz * s, hx / 100],
    [x * s + z * c, dx * s + dz * c, hz / 100],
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
  if (seed !== COLLISION_BOUNDS.seed) throw new Error('Street collision seed mismatch');
  const spawn = { x: CAMPOS_HOME.x, y: CAMPOS_HOME.y, z: CAMPOS_HOME.z, angle: CAMPOS_HOME.yaw };

  function garageHomes(): Point[] {
    return [spawn];
  }

  function homeForChunk(cx: number, cy: number): (Point & { y?: number }) | null {
    const spot = camposRespawn({ cx, cy });
    return spot ? { x: spot.x, y: spot.y, z: spot.z } : null;
  }

  function movementFraction(from: Point, to: Point): number {
    let fraction = 1;
    const x0 = Math.min(from.x, to.x), x1 = Math.max(from.x, to.x);
    const z0 = Math.min(from.z, to.z), z1 = Math.max(from.z, to.z);
    for (let j = Math.round((z0 - 30) / TILE_DEPTH_M); j <= Math.round((z1 + 30) / TILE_DEPTH_M); j++) {
      for (let i = Math.round((x0 - 30) / TILE_WIDTH_M); i <= Math.round((x1 + 30) / TILE_WIDTH_M); i++) {
        const colliders = COLLISION_BOUNDS.tiles[i + ',' + j] ?? [];
        for (const collider of colliders) {
          const cx = collider[0] / 100, cz = collider[1] / 100;
          const radius = (collider[2] + collider[3]) / 100;
          if (cx + radius < x0 || cx - radius > x1 || cz + radius < z0 || cz - radius > z1) continue;
          const hit = buildingHit(from, to, collider);
          if (hit !== null) fraction = Math.min(fraction, hit);
        }
      }
    }
    return fraction;
  }

  function inspectTraffic(actor: Point, seconds: number, observations: readonly TrafficObservation[],
    previous: readonly (TrafficObservation & { time: number; firstSeen: number; version?: string })[], target?: string) {
    let reason = 'RUA_CARRO_AUSENTE';
    const known = new Map(previous.filter(car => car.version === version).map(car => [car.id, car]));
    const accepted: (TrafficObservation & {
      grade?: number; type: VehicleType; livery: number; time: number; firstSeen: number; version: string;
      trailer?: Point & { y: number; grade: number; angle: number; halfLength: number };
    })[] = [];
    const seen = new Set<string>();
    function inspect(car: TrafficObservation): string | undefined {
      if (seen.has(car.id) || Math.hypot(car.x - actor.x, car.z - actor.z) > 260) return 'RUA_CARRO_ALCANCE';
      seen.add(car.id);
      if (!/^-?\d{1,3}:-?\d{1,3}:\d{1,5}:\d{1,3}$/.test(car.id)) return 'RUA_CARRO_ID';
      const [i, j, lane, bin] = car.id.split(':').map(Number) as [number, number, number, number];
      if ([i, j, lane, bin].join(':') !== car.id) return 'RUA_CARRO_ID';
      const nearby = Math.abs(i - Math.round(actor.x / TILE_WIDTH_M)) <= 1 && Math.abs(j - Math.round(actor.z / TILE_DEPTH_M)) <= 1;
      const key = [i, j].join(',');
      const city = urbanLanes.get(key), urban = !!city;
      if (key === CAMPOS_LANE_KEY && !CAMPOS_TRAFFIC) return 'RUA_CARRO_MAPA';
      if (!urban && !place?.has(i, j)) return 'RUA_CARRO_MAPA';
      const source = city ? city.lanes : lanesAt(i, j);
      const path = source?.graph.paths[lane];
      if (!source || !path || path.kind !== 'lane' || source.flags[lane]! & GHOST) return 'RUA_CARRO_FAIXA';
      if (!urban && !placePath(path)) return 'RUA_CARRO_FAIXA';
      const spacing = populationSpacing(path.rank);
      const station = bin * spacing + firstTrafficStation(seed, [i, j, lane].join(':'), path.rank);
      if (station >= path.length) return 'RUA_CARRO_ORIGEM';
      const appearance = trafficAppearance(seed, car.id);
      const maxSpeed = STREET_CONFIG.VEHICLES[appearance.type].maxSpeed;
      if (car.speed > maxSpeed + 8) return 'RUA_CARRO_VELOCIDADE';
      const travelBudget = spacing + maxSpeed * Math.min(seconds, 60) + 3;
      const last = known.get(car.id);
      if (last) {
        const dt = seconds - last.time;
        if (dt < 0 || Math.hypot(car.x - last.x, car.z - last.z) > Math.min(260, dt * (maxSpeed + 8)) + 3) return 'RUA_CARRO_DESLOCAMENTO';
      } else {
        let k = 0;
        while (k + 1 < path.cum.length - 1 && path.cum[k + 1]! < station) k++;
        const offset = station - path.cum[k]!;
        const x = path.xs[k]! + offset * path.fx[k]!, z = path.zs[k]! + offset * path.fz[k]!;
        if (Math.hypot(car.x - x, car.z - z) > travelBudget) return 'RUA_CARRO_DISTANCIA_ORIGEM';
      }
      const area = city ? city.lanes : lanesAt(Math.round(car.x / TILE_WIDTH_M), Math.round(car.z / TILE_DEPTH_M));
      const hit = { path: 0, seg: 0, s: 0, dist: 0 };
      if (!area || !nearestOnPaths(area.graph, car.x, car.z, false, 8,
        Math.sin(car.angle), Math.cos(car.angle), hit, car.y)) return 'RUA_CARRO_FORA_DA_VIA';
      let road = area.graph.paths[hit.path]!;
      if (urban && !last) {
        const radius = minimumRadius(appearance.type);
        // Turns share an approach and streets overlap, so several lanes can lie in one place: take the nearest one this car can have reached.
        const unreachable = new Set<number>();
        while (!reachableTownLane(area.graph, path, station, road, hit.s, travelBudget, radius)) {
          unreachable.add(road.id);
          if (!nearestOnPaths(area.graph, car.x, car.z, false, 8,
            Math.sin(car.angle), Math.cos(car.angle), hit, car.y, radius, unreachable)) return 'RUA_CARRO_ROTA';
          road = area.graph.paths[hit.path]!;
        }
      }
      if (!urban && !nearby && (!placePath(road) || (!last && path.edgeId !== road.edgeId))) return 'RUA_CARRO_ROTA';
      const k = hit.seg, offset = hit.s - road.cum[k]!;
      const laneY = road.ys[k]! + (road.ys[k + 1]! - road.ys[k]!) * offset / (road.cum[k + 1]! - road.cum[k]! || 1);
      const grade = Math.abs(road.ys[k + 1]! - road.ys[k]!) / Math.max(0.01, road.cum[k + 1]! - road.cum[k]!);
      if (Math.abs(car.y - laneY) > Math.min(2.25, 1.5 + grade * 3)) return 'RUA_CARRO_ALTURA';
      if (last && Math.abs(last.y - laneY) > (seconds - last.time) * 8 + 1) return 'RUA_CARRO_DESNIVEL';
      const ground = city ? city.ground : highwayGround;
      ground?.atHeight?.(laneY);
      const heavy = appearance.type === 'truck' || appearance.type === 'semi';
      const pose = heavy ? { pos: { x: car.x, y: car.z }, angle: car.angle, roadY: laneY, roadGrade: 0 } : undefined;
      if (ground && pose) supportAxles(ground, pose, STREET_CONFIG.VEHICLES[appearance.type].len * STREET_CONFIG.WHEELBASE_RATIO);
      let trailer;
      if (pose && appearance.type === 'semi' && car.trailerAngle !== undefined) {
        const angle = car.trailerAngle;
        const delta = angle - car.angle;
        if (Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) <= HITCH_LIMIT + 0.001) {
          const x = car.x + Math.sin(car.angle) * SEMI_FIFTH_Z - Math.sin(angle) * SEMI_KINGPIN_Z;
          const z = car.z + Math.cos(car.angle) * SEMI_FIFTH_Z - Math.cos(angle) * SEMI_KINGPIN_Z;
          const pinY = pose.roadY + pose.roadGrade * SEMI_FIFTH_Z;
          const axleY = ground?.groundY(x + Math.sin(angle) * SEMI_TRAILER_AXLE_Z, z + Math.cos(angle) * SEMI_TRAILER_AXLE_Z);
          const slope = axleY == null ? pose.roadGrade * Math.cos(delta) : (pinY - axleY) / (SEMI_KINGPIN_Z - SEMI_TRAILER_AXLE_Z);
          trailer = { x, z, y: pinY - slope * SEMI_KINGPIN_Z, grade: slope, angle, halfLength: SEMI_TRAILER_LEN / 2 };
        }
      }
      accepted.push({ ...car, trailer, y: pose?.roadY ?? laneY, grade: pose?.roadGrade, type: appearance.type, livery: appearance.livery ?? -1,
        version, time: seconds, firstSeen: last?.firstSeen ?? seconds });
    }
    for (const car of observations) {
      const rejected = inspect(car);
      if (car.id === target && rejected) reason = rejected;
    }
    return { accepted, reason, version };
  }
  return { spawn, garageHomes, homeForChunk, movementFraction, inspectTraffic };
}
