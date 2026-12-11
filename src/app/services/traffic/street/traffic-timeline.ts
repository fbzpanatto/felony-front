import { CONFIG } from '../../../models/constants';
import { DRIVE_SIDE, lateralRoadOffset } from '../../../models/road-profile';
import { BUS_LIVERY_COLORS, SEMI_LIVERIES, TRUCK_BRANDS } from '../../../models/vehicle-liveries';
import type { VehicleType } from '../../../models/types';
import { lerp, mulberry32, wrapAngle } from '../../../models/utils';
import { TILE_DEPTH_M, TILE_WIDTH_M } from '../../../models/world-descriptor';
import { CIVIL_MIX } from '../../vehicles/factory/vehicle-mix';
import { GHOST, nearestOnPaths, type StreetPath, type StreetTileLanes } from './lane-graph';
import { TRAFFIC_CYCLE_TICKS, TRAFFIC_TICK, trafficFootprint, TrafficReservations } from './traffic-reservations';

type Flat = { x: number; z: number };
const civilWeights = CIVIL_MIX.reduce((sum, [, weight]) => sum + weight, 0);
const CYCLE_SECONDS = TRAFFIC_CYCLE_TICKS * TRAFFIC_TICK;
export const STREET_TRAFFIC_RADIUS = 110;
export const STREET_TRAFFIC_LIMIT = 32;

export interface TrafficSlot {
  type: VehicleType;
  livery: number;
  route: StreetPath[];
  length: number;
  start: number;
  speed: number;
  phase: number;
  side: number;
  tileX: number;
  tileZ: number;
}

export interface StreetVehicle extends Flat {
  id: string;
  type: VehicleType;
  livery: number;
  y: number;
  angle: number;
  speed: number;
}

function civilType(random: () => number): VehicleType {
  let weight = random() * civilWeights;
  for (const [type, count] of CIVIL_MIX) {
    weight -= count;
    if (weight <= 0) return type;
  }
  return 'sedan';
}

function rng(key: string): () => number {
  let hash = 2166136261;
  for (const char of key) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return mulberry32(hash >>> 0);
}

function traceRoute(lanes: StreetTileLanes, first: StreetPath, random: () => number): StreetPath[] {
  const route: StreetPath[] = [first];
  let path = first;
  let length = first.length;
  while (length < 360 || path.kind !== 'lane') {
    const next = path.prefer.filter(id => !(lanes.flags[id]! & GHOST) && !route.includes(lanes.graph.paths[id]!));
    if (!next.length) break;
    path = lanes.graph.paths[next[Math.floor(random() * next.length)]!]!;
    route.push(path);
    length += path.length;
  }
  return route;
}

export function makeTrafficSlots(
  seed: string, i: number, j: number, lanes: StreetTileLanes, spawn?: Flat & { angle: number },
): TrafficSlot[] {
  const random = rng(seed + '/' + i + ',' + j);
  const paths = lanes.graph.paths.filter(p => p.kind === 'lane' && !(lanes.flags[p.id]! & GHOST) && p.length >= 18);
  const cars: TrafficSlot[] = [];
  const reservations = new TrafficReservations();
  const candidate = (route: StreetPath[], type: VehicleType, start: number, speed: number, side = 0): TrafficSlot => {
    const colors = type === 'truck' ? TRUCK_BRANDS : type === 'semi' ? SEMI_LIVERIES : type === 'bus' ? BUS_LIVERY_COLORS : [];
    return {
      type, livery: colors.length ? Math.floor(random() * colors.length) : -1, route,
      length: route.reduce((s, path) => s + path.length, 0), start, speed, phase: 0,
      side, tileX: i * TILE_WIDTH_M, tileZ: j * TILE_DEPTH_M,
    };
  };
  const admit = (slot: TrafficSlot): void => {
    const duration = slot.speed ? (slot.length - slot.start) / slot.speed : CYCLE_SECONDS;
    if (slot.speed && duration > CYCLE_SECONDS - TRAFFIC_TICK) return;
    const samples = Array.from({ length: Math.min(TRAFFIC_CYCLE_TICKS, Math.ceil(duration / TRAFFIC_TICK) + 1) },
      (_, tick) => {
        const pose = poseAt(slot, Math.min(slot.length, slot.start + tick * TRAFFIC_TICK * slot.speed));
        return pose && trafficFootprint(pose, slot.type, slot.speed);
      });
    if (!samples.some(Boolean)) return;
    const firstPhase = Math.floor(random() * TRAFFIC_CYCLE_TICKS);
    for (let attempt = 0; attempt < 18; attempt++) {
      const phase = (firstPhase + attempt * 11) % TRAFFIC_CYCLE_TICKS;
      if (!reservations.reserve(samples, phase)) continue;
      slot.phase = phase * TRAFFIC_TICK;
      cars.push(slot);
      return;
    }
  };
  const parkStarter = (type: VehicleType, direction: number, distance: number): void => {
    if (i || j || !spawn) return;
    const hit = { path: -1, seg: 0, s: 0, dist: 0 };
    const hx = direction * Math.sin(spawn.angle), hz = direction * Math.cos(spawn.angle);
    if (!nearestOnPaths(lanes.graph, spawn.x, spawn.z, true, 18, hx, hz, hit, 0)) return;
    const inner = lanes.graph.paths[hit.path]!;
    const fx = inner.fx[hit.seg]!, fz = inner.fz[hit.seg]!;
    const offset = lateralRoadOffset({ x: fx, z: fz }, DRIVE_SIDE * CONFIG.LANE);
    const along = hit.s - inner.cum[hit.seg]!;
    const outer = { ...hit };
    if (!nearestOnPaths(lanes.graph, inner.xs[hit.seg]! + fx * along + offset.x,
      inner.zs[hit.seg]! + fz * along + offset.z, true, CONFIG.LANE / 2, fx, fz, outer, 0)) return;
    const curb = lanes.graph.paths[outer.path]!;
    if (curb.edgeId !== inner.edgeId || curb.id === inner.id || curb.length <= 20) return;
    const place = Math.max(6, Math.min(curb.length - 6, outer.s + distance));
    admit(candidate([curb], type, place, 0, DRIVE_SIDE * 3.3));
  };
  parkStarter('pickup', -1, 9);
  parkStarter('truck', 1, 13);
  for (const path of paths) {
    const count = Math.max(2, Math.ceil(path.length / 75));
    for (let n = 0; n < count; n++) {
      const route = traceRoute(lanes, path, random);
      const start = path.length * n / count;
      const speed = Math.min(path.speedLimit, 7 + random() * 4);
      admit(candidate(route, civilType(random), start, speed));
    }
  }
  return cars;
}

function poseAt(slot: TrafficSlot, distance: number): (Flat & { y: number; angle: number }) | null {
  let path = slot.route[0]!;
  for (const leg of slot.route) {
    path = leg;
    if (distance <= path.length) break;
    distance -= path.length;
  }
  let left = 0, right = path.cum.length - 1;
  while (left + 1 < right) {
    const mid = (left + right) >>> 1;
    if (path.cum[mid]! <= distance) left = mid;
    else right = mid;
  }
  const f = (distance - path.cum[left]!) / (path.cum[right]! - path.cum[left]! || 1);
  const at = (v: Float64Array) => lerp(v[left]!, v[right]!, f);
  const angle = path.angle[left]! + f * wrapAngle(path.angle[right]! - path.angle[left]!);
  const x = at(path.xs) + Math.cos(angle) * slot.side;
  const z = at(path.zs) - Math.sin(angle) * slot.side;
  // Tiles build their schedules independently, so keep each vehicle's footprint within its tile.
  const spec = CONFIG.VEHICLES[slot.type];
  const clearance = Math.hypot(spec.len, spec.wid) / 2 + 0.5;
  if (Math.abs(x - slot.tileX) + clearance >= TILE_WIDTH_M / 2
    || Math.abs(z - slot.tileZ) + clearance >= TILE_DEPTH_M / 2) return null;
  return { x, y: at(path.ys), z, angle };
}

export function sampleTrafficSlot(slot: TrafficSlot, id: string, seconds: number): StreetVehicle | null {
  const elapsed = (Math.max(0, seconds) + CYCLE_SECONDS - slot.phase) % CYCLE_SECONDS;
  const distance = slot.start + slot.speed * elapsed;
  if (distance >= slot.length) return null;
  const pose = poseAt(slot, distance);
  return pose && { ...pose, id, type: slot.type, livery: slot.livery, speed: slot.speed };
}
