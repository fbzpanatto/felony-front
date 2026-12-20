import { CAMPOS_AXIS } from './campos-axis';
import { mulberry32 } from './utils';
import { hashSeed, STREET_HALF_EXTENT_CM } from './organic-street-network';
import { streetTileOrigin } from './organic-street-region';

export const WORLD_VERSION = 'world-v4';
export const WORLD_RADIUS_M = 100_000;
export const WORLD_NORTH = '-z' as const;
export const CITY_TILE_RADIUS = 4;
export const CORRIDOR_HALF_WIDTH_M = 40;
export const TILE_WIDTH_M = STREET_HALF_EXTENT_CM.x * 2 / 100;
export const TILE_DEPTH_M = STREET_HALF_EXTENT_CM.z * 2 / 100;
export const CAMPOS_TOP = Object.freeze({ x: 8 * TILE_WIDTH_M, y: 982, z: -126 * TILE_DEPTH_M });
// Marginal Tietê portal of the São Paulo pack, south-west of the SP-070 roadworks; tile-aligned.
export const SAO_PAULO_ORIGIN = Object.freeze({ x: -1 * TILE_WIDTH_M, y: 0, z: -3 * TILE_DEPTH_M });
export const COAST_VERTICES = 72;
export const HIGHWAY_ACCESS_SPACING_M = 15_000;

const COAST_BASE_M = 98_500;
const RING_HALF_M = { x: 84_000, z: 70_000 };
const RING_CORNER_M = 40_000;
const RING_ARC_STEPS = 12;

export const TAUBATE = Object.freeze({ x: 4282.55, z: -25920 });
const SP070_AXIS: readonly WorldPoint[] = [
  { x: 10, z: -1980 }, { x: 77, z: -2977 }, { x: 167, z: -3972 }, { x: 196, z: -4967 }, { x: 7, z: -5949 }, { x: -182, z: -6930 },
  { x: -317, z: -7896 }, { x: -163, z: -8873 }, { x: 505, z: -9560 }, { x: 1129, z: -10339 }, { x: 1609, z: -11201 }, { x: 2246, z: -11967 },
  { x: 2652, z: -12881 }, { x: 2926, z: -13838 }, { x: 3036, z: -14829 }, { x: 2957, z: -15826 },
];

export type WorldPoint = { readonly x: number; readonly z: number };
export type WorldBounds = { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };
export type WorldRegion = 'home-city' | 'touge' | 'sertao' | 'coast' | 'industry' | 'sea';
export type TileKind = 'street-city' | 'open' | 'sea';
export type AccessKind = 'city-exit' | 'access' | 'ring-junction';
export type HighwayAccess = WorldPoint & { readonly kind: AccessKind };
export type Highway = { readonly id: string; readonly points: readonly WorldPoint[]; readonly accessPoints: readonly HighwayAccess[] };
export type WorldDescriptor = {
  readonly version: string;
  readonly radiusM: number;
  readonly north: typeof WORLD_NORTH;
  readonly camposTop: typeof CAMPOS_TOP;
  readonly coast: readonly WorldPoint[];
  readonly cityTiles: number;
  readonly ringRoad: readonly WorldPoint[];
  readonly highways: readonly Highway[];
};

function deepFreeze<T>(value: T): T {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return value;
  Object.values(value).forEach(deepFreeze);
  return Object.freeze(value);
}

function buildCoast(): readonly WorldPoint[] {
  // Pinned to world-v1: the coast must not move when WORLD_VERSION is bumped.
  const rng = mulberry32(hashSeed('world-v1/coast'));
  const phase = [rng(), rng(), rng()].map(unit => unit * Math.PI * 2);
  return Array.from({ length: COAST_VERTICES }, (_, k) => {
    const a = k / COAST_VERTICES * Math.PI * 2;
    const r = COAST_BASE_M + 600 * Math.sin(2 * a + phase[0]!) + 400 * Math.sin(3 * a + phase[1]!) + 300 * Math.sin(5 * a + phase[2]!);
    return { x: Math.round(r * Math.cos(a)), z: Math.round(r * Math.sin(a)) };
  });
}

function buildRingRoad(): readonly WorldPoint[] {
  const cx = RING_HALF_M.x - RING_CORNER_M, cz = RING_HALF_M.z - RING_CORNER_M;
  const corners = [{ x: -cx, z: -cz, from: Math.PI }, { x: cx, z: -cz, from: -Math.PI / 2 }, { x: cx, z: cz, from: 0 }, { x: -cx, z: cz, from: Math.PI / 2 }];
  return corners.flatMap(({ x, z, from }) => Array.from({ length: RING_ARC_STEPS + 1 }, (_, s) => {
    const a = from + s / RING_ARC_STEPS * Math.PI / 2;
    return { x: Math.round(x + RING_CORNER_M * Math.cos(a)), z: Math.round(z + RING_CORNER_M * Math.sin(a)) };
  }));
}

export function cityBoundsM(): WorldBounds {
  const x = CITY_TILE_RADIUS * TILE_WIDTH_M + TILE_WIDTH_M / 2, z = CITY_TILE_RADIUS * TILE_DEPTH_M + TILE_DEPTH_M / 2;
  return { minX: -x, maxX: x, minZ: -z, maxZ: z };
}

function buildHighway(id: string, from: WorldPoint, to: WorldPoint): Highway {
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  const steps = Math.max(1, Math.round(length / HIGHWAY_ACCESS_SPACING_M));
  const accessPoints = Array.from({ length: steps + 1 }, (_, s): HighwayAccess => {
    const t = s / steps;
    const kind: AccessKind = s === 0 ? 'city-exit' : s === steps ? 'ring-junction' : 'access';
    return { kind, x: Math.round(from.x + (to.x - from.x) * t), z: Math.round(from.z + (to.z - from.z) * t) };
  });
  return { id, points: [from, to], accessPoints };
}

function buildSp070(): Highway {
  const exit: HighwayAccess = { kind: 'city-exit', x: 0, z: cityBoundsM().minZ };
  return { id: 'sp070', points: [exit, ...SP070_AXIS, ...CAMPOS_AXIS], accessPoints: [
    exit, { kind: 'access', ...TAUBATE }, { kind: 'access', x: CAMPOS_TOP.x, z: CAMPOS_TOP.z },
  ] };
}

function buildHighways(): readonly Highway[] {
  const { minX, maxX, maxZ } = cityBoundsM();
  return [
    buildSp070(),
    buildHighway('highway-south', { x: 0, z: maxZ }, { x: 0, z: RING_HALF_M.z }),
    buildHighway('highway-east', { x: maxX, z: 0 }, { x: RING_HALF_M.x, z: 0 }),
    buildHighway('highway-west', { x: minX, z: 0 }, { x: -RING_HALF_M.x, z: 0 }),
  ];
}

let memo: WorldDescriptor | null = null;

export function worldDescriptor(): WorldDescriptor {
  memo ??= deepFreeze({
    version: WORLD_VERSION, radiusM: WORLD_RADIUS_M, north: WORLD_NORTH, camposTop: CAMPOS_TOP, coast: buildCoast(),
    cityTiles: CITY_TILE_RADIUS, ringRoad: buildRingRoad(), highways: buildHighways(),
  });
  return memo;
}

export const coast = (): readonly WorldPoint[] => worldDescriptor().coast;
export const ringRoad = (): readonly WorldPoint[] => worldDescriptor().ringRoad;
export const highways = (): readonly Highway[] => worldDescriptor().highways;

function insidePolygon(polygon: readonly WorldPoint[], x: number, z: number): boolean {
  let inside = false;
  for (let a = 0, b = polygon.length - 1; a < polygon.length; b = a++) {
    const p = polygon[a]!, q = polygon[b]!;
    if ((p.z > z) !== (q.z > z) && x < (q.x - p.x) * (z - p.z) / (q.z - p.z) + p.x) inside = !inside;
  }
  return inside;
}

export function insideCoast(xM: number, zM: number): boolean {
  return insidePolygon(coast(), xM, zM);
}

function insideCity(xM: number, zM: number): boolean {
  const { minX, maxX, minZ, maxZ } = cityBoundsM();
  return xM >= minX && xM <= maxX && zM >= minZ && zM <= maxZ;
}

export function regionAt(xM: number, zM: number): WorldRegion {
  if (insideCity(xM, zM)) return 'home-city';
  if (!insideCoast(xM, zM)) return 'sea';
  const bearing = (Math.atan2(xM, -zM) * 180 / Math.PI + 360) % 360;
  if (bearing >= 315 || bearing < 45) return 'touge';
  if (bearing < 135) return 'industry';
  if (bearing < 225) return 'coast';
  return 'sertao';
}

function tileRect(i: number, j: number): WorldBounds {
  const { x, z } = streetTileOrigin(i, j);
  return { minX: x / 100 - TILE_WIDTH_M / 2, maxX: x / 100 + TILE_WIDTH_M / 2, minZ: z / 100 - TILE_DEPTH_M / 2, maxZ: z / 100 + TILE_DEPTH_M / 2 };
}

export function tileKind(i: number, j: number): TileKind {
  if (Math.abs(i) <= CITY_TILE_RADIUS && Math.abs(j) <= CITY_TILE_RADIUS) return 'street-city';
  const { minX, maxX, minZ, maxZ } = tileRect(i, j);
  return insideCoast((minX + maxX) / 2, (minZ + maxZ) / 2) ? 'open' : 'sea';
}

function segmentHitsRect(a: WorldPoint, b: WorldPoint, rect: WorldBounds): boolean {
  let t0 = 0, t1 = 1;
  const slabs: readonly (readonly [number, number, number, number])[] = [[a.x, b.x - a.x, rect.minX, rect.maxX], [a.z, b.z - a.z, rect.minZ, rect.maxZ]];
  for (const [origin, delta, lo, hi] of slabs) {
    if (delta === 0) { if (origin < lo || origin > hi) return false; continue; }
    const near = (lo - origin) / delta, far = (hi - origin) / delta;
    t0 = Math.max(t0, Math.min(near, far));
    t1 = Math.min(t1, Math.max(near, far));
    if (t0 > t1) return false;
  }
  return true;
}

function polylineHitsRect(points: readonly WorldPoint[], closed: boolean, rect: WorldBounds): boolean {
  const last = closed ? points.length : points.length - 1;
  for (let k = 0; k < last; k++) if (segmentHitsRect(points[k]!, points[(k + 1) % points.length]!, rect)) return true;
  return false;
}

export function corridorsAt(i: number, j: number): readonly string[] {
  const rect = tileRect(i, j);
  const wide: WorldBounds = { minX: rect.minX - CORRIDOR_HALF_WIDTH_M, maxX: rect.maxX + CORRIDOR_HALF_WIDTH_M, minZ: rect.minZ - CORRIDOR_HALF_WIDTH_M, maxZ: rect.maxZ + CORRIDOR_HALF_WIDTH_M };
  const ids: string[] = [];
  if (polylineHitsRect(ringRoad(), true, wide)) ids.push('ring-road');
  for (const { id, points } of highways()) if (polylineHitsRect(points, false, wide)) ids.push(id);
  return ids;
}
