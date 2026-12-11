import { SIDEWALK_H } from './city-levels';
import { clipDistrictBounds, districtCellAt, districtCellBounds, districtCellsFor, frameBounds, freezeDistrict,
  type DistrictBounds, type DistrictPoint } from './organic-district-geometry';
import type { OrganicDistrictParcelPlan } from './organic-district-parcels';
import type { OrganicDistrictPlan } from './organic-district';
import { districtPolygonBounds, districtRectangle, intersectDistrictPolygons, organicJunctionLayout, organicPolygonContains,
  type ConvexDistrictPatch } from './organic-junction-layout';
import { remapOrganicJunctionWalk } from './organic-junction-walk';

interface Grade { readonly axis: 'x' | 'z'; readonly curb: number; readonly level: number }
export interface DistrictSurface {
  readonly id: string;
  readonly kind: 'road' | 'junction' | 'sidewalk' | 'crossing-ramp' | 'driveway' | 'parcel' | 'base';
  readonly finish: 'asphalt' | 'paving' | 'grass';
  readonly bounds: DistrictBounds;
  readonly points?: ConvexDistrictPatch;
  readonly y: number;
  readonly grade?: Grade;
}
interface OrganicJunctionPhysicalLayout {
  readonly id: string;
  readonly nodeId: string;
  readonly classify: ReturnType<typeof organicJunctionLayout>['classify'];
  readonly apron: DistrictBounds;
  readonly pavement: readonly ConvexDistrictPatch[];
  readonly walk: readonly ConvexDistrictPatch[];
  readonly returnRadii: readonly number[];
  readonly elbow?: ReturnType<typeof organicJunctionLayout>['elbow'];
}
export interface DistrictElevationBoundary {
  readonly start: DistrictPoint;
  readonly end: DistrictPoint;
  readonly startY: readonly [lower: number, upper: number];
  readonly endY: readonly [lower: number, upper: number];
}
const EPSILON = 1e-8;
const PHYSICAL_VERSION = 'organic-district-physical-v5';

function subtract(bounds: DistrictBounds, cut: DistrictBounds): DistrictBounds[] {
  const b = clipDistrictBounds(bounds, cut);
  if (!b) return [bounds];
  return [
    { ...bounds, maxX: b.minX }, { ...bounds, minX: b.maxX },
    { ...b, minZ: bounds.minZ, maxZ: b.minZ }, { ...b, minZ: b.maxZ, maxZ: bounds.maxZ },
  ].filter(p => p.maxX - p.minX > EPSILON && p.maxZ - p.minZ > EPSILON);
}

export function organicSurfaceY(surface: DistrictSurface, x: number, z: number): number {
  const { grade, y } = surface;
  if (!grade) return y;
  return y * Math.max(0, Math.min(1, ((grade.axis === 'x' ? x : z) - grade.curb) / (grade.level - grade.curb)));
}

export function buildOrganicDistrictPhysicalSurface(district: OrganicDistrictPlan, parcels: OrganicDistrictParcelPlan) {
  if (district.status !== 'planned' || parcels.descriptor.districtId !== district.descriptor.id) {
    throw new Error('Organic physical surface requires matching planned road and parcel descriptors');
  }
  const roads = new Map(district.roads.map(road => [road.id, road]));
  const replacements: DistrictSurface[] = [];
  const ramps = district.reservations.filter(part => part.kind === 'ramp');
  for (const { id, sourceId, bounds } of ramps) {
    const road = roads.get(sourceId)!;
    const axis = road.tangent.x ? 'z' : 'x';
    const [a, b] = axis === 'x' ? [bounds.minX, bounds.maxX] : [bounds.minZ, bounds.maxZ];
    const [curb, level] = Math.abs(a - road.start[axis]) < Math.abs(b - road.start[axis]) ? [a, b] : [b, a];
    replacements.push({ id, kind: 'crossing-ramp', bounds, finish: 'paving', y: road.sidewalk.elevation, grade: { axis, curb, level } });
  }
  for (const { id, roadId, vehicleArrival } of parcels.parcels) {
    if (!vehicleArrival) continue;
    const road = roads.get(roadId)!;
    const { bounds, walkY, riseDepth } = vehicleArrival.sidewalk;
    const axis = road.tangent.x ? 'z' : 'x';
    const [a,b] = axis === 'x' ? [bounds.minX, bounds.maxX] : [bounds.minZ, bounds.maxZ];
    const sign = Math.abs(a - road.start[axis]) < Math.abs(b - road.start[axis]) ? 1 : -1;
    const curb = sign > 0 ? a : b;
    const level = curb + sign * riseDepth;
    const [near, far] = sign > 0 ? [curb, level] : [level, curb];
    const gradeBounds = axis === 'x' ? { ...bounds, minX: near, maxX: far } : { ...bounds, minZ: near, maxZ: far };
    replacements.push({ id: `${id}/curb-cut`, kind: 'driveway', bounds: gradeBounds, finish: 'paving', y: walkY,
      grade: { axis, curb, level } });
    for (const leftover of subtract(bounds, gradeBounds)) {
      replacements.push({ id: `${id}/curb-cut/level`, kind: 'driveway', bounds: leftover, finish: 'paving', y: walkY });
    }
  }

  const surfaces: DistrictSurface[] = [...replacements];
  const junctionNodes = new Set(district.junctions.map(junction => junction.nodeId));
  const layouts: OrganicJunctionPhysicalLayout[] = [];
  for (const { id, kind, bounds, sourceId } of district.reservations) {
    if (kind === 'road') {
      surfaces.push({ id, kind, bounds, finish: 'asphalt', y: 0 });
    } else if (kind === 'junction') {
      const match = district.junctions.find(junction => junction.nodeId === sourceId)!;
      const center = district.nodes.find(node => node.id === match.nodeId)!;
      const arms = district.roads.flatMap(road => {
        const sign = road.start.id === center.id ? 1 : road.end.id === center.id ? -1 : 0;
        if (!sign) return [];
        const outward = { x: road.tangent.x * sign, z: road.tangent.z * sign };
        const mouth = district.descriptor.recipe.junctionHalfWidth;
        for (const side of [-1, 1]) {
          const collar = frameBounds(center, outward, mouth, mouth + road.sidewalk.width,
            side * road.halfWidth, side * (road.halfWidth + road.sidewalk.width));
          surfaces.push({ id: `${id}/walk-mouth/${road.key}/${side}`, kind: 'sidewalk', bounds: collar,
            finish: 'paving', y: road.sidewalk.elevation });
        }
        return [{ outward, halfWidth: road.halfWidth, sidewalkWidth: road.sidewalk.width }];
      });
      const { classify, pavement, walk, landscape, returnRadii, elbow } = organicJunctionLayout(center, bounds, arms, match.movements);
      layouts.push({ id, nodeId: match.nodeId, classify, apron: bounds, pavement, walk, returnRadii, ...(elbow && { elbow }) });
      const patches = (pieces: readonly ConvexDistrictPatch[], part: DistrictSurface['kind'],
        finish: DistrictSurface['finish'], y: number): void => {
        surfaces.push(...pieces.map(points => ({ id, kind: part, points, bounds: districtPolygonBounds(points), finish, y })));
      };
      patches(pavement, 'junction', 'asphalt', 0);
      patches(walk, 'sidewalk', 'paving', SIDEWALK_H);
      patches(landscape, 'base', 'grass', 0);
    } else if (kind === 'sidewalk' && !junctionNodes.has(sourceId)) {
      let pieces = [bounds];
      for (const { bounds: cut } of replacements) pieces = pieces.flatMap(piece => subtract(piece, cut));
      surfaces.push(...pieces.map(piece => ({ id, kind, bounds: piece, finish: 'paving', y: SIDEWALK_H } as const)));
    }
  }
  for (const { use, roadId, walk, placement, support: { id, bounds, y } } of parcels.parcels) {
    if (use === 'tree') continue;
    const hasYard = use === 'home' || use === 'residential' || use === 'court';
    const foundation = hasYard ? clipDistrictBounds(bounds, placement.visualBounds) : bounds;
    if (!foundation) throw new Error('Organic parcel foundation is outside its lot');
    surfaces.push({ id, kind: 'parcel', bounds: foundation, finish: 'paving', y });
    if (!hasYard || !walk) continue;
    const street = walk.points[0];
    const entry = walk.bounds;
    const axis = roads.get(roadId)!.tangent.x ? 'z' : 'x';
    const edge = axis === 'x'
      ? (street.x < placement.pose.x ? foundation.minX : foundation.maxX)
      : (street.z < placement.pose.z ? foundation.minZ : foundation.maxZ);
    const approach = clipDistrictBounds(bounds, axis === 'x'
      ? { ...entry, minX: Math.min(entry.minX, edge), maxX: Math.max(entry.maxX, edge) }
      : { ...entry, minZ: Math.min(entry.minZ, edge), maxZ: Math.max(entry.maxZ, edge) });
    if (!approach) continue;
    for (const patch of subtract(approach, foundation)) {
      surfaces.push({ id: `${id}/entry`, kind: 'parcel', bounds: patch, finish: 'paving', y });
    }
  }
  const first = districtCellBounds({ i: Math.min(...parcels.cells.map(cell => cell.i)), j: Math.min(...parcels.cells.map(cell => cell.j)) });
  const last = districtCellBounds({ i: Math.max(...parcels.cells.map(cell => cell.i)), j: Math.max(...parcels.cells.map(cell => cell.j)) });
  const extent = { minX: first.minX, maxX: last.maxX, minZ: first.minZ, maxZ: last.maxZ };
  const coverage = [...surfaces.flatMap(surface => surface.points ? [] : [surface.bounds]), ...layouts.map(layout => layout.apron)];
  const cellSurfaces: Record<string, DistrictSurface[]> = {};
  for (const surface of surfaces) for (const { i, j } of districtCellsFor(surface.bounds)) {
    (cellSurfaces[`${i},${j}`] ??= []).push(surface);
  }
  const descriptor = {
    mode: 'organic' as const, version: PHYSICAL_VERSION,
    id: JSON.stringify([PHYSICAL_VERSION, district.descriptor.id, parcels.descriptor.id]),
    districtId: district.descriptor.id, parcelId: parcels.descriptor.id,
  };
  return freezeDistrict({ descriptor, districtId: district.descriptor.id, extent, surfaces, layouts, coverage, cellSurfaces,
    boundaries: districtPhysicalBoundaries(surfaces),
    junctionMovements: district.junctions.flatMap(junction => junction.movements), ...remapOrganicJunctionWalk(district, layouts) });
}

export type OrganicDistrictPhysicalSurface = ReturnType<typeof buildOrganicDistrictPhysicalSurface>;

export function sliceOrganicSurfaces(plan: Pick<OrganicDistrictPhysicalSurface, 'extent' | 'surfaces' | 'coverage'>, cell: DistrictBounds): DistrictSurface[] {
  const cellBounds = clipDistrictBounds(plan.extent, cell);
  if (!cellBounds) return [];
  const pieces = plan.surfaces.flatMap(p => {
    const bounds = clipDistrictBounds(p.bounds, cell);
    if (!bounds) return [];
    if (!p.points) return [{ ...p, bounds }];
    const points = intersectDistrictPolygons(p.points, districtRectangle(cell));
    return points.length ? [{ ...p, points, bounds: districtPolygonBounds(points) }] : [];
  });
  let base = [cellBounds];
  for (const bounds of plan.coverage) base = base.flatMap(piece => subtract(piece, bounds));
  pieces.push(...base.map(bounds => ({ id: 'base', kind: 'base', bounds, finish: 'grass', y: 0 } as const)));
  return pieces;
}

function containsBounds({ minX, maxX, minZ, maxZ }: DistrictBounds, x: number, z: number): boolean {
  return x >= minX - EPSILON && x <= maxX + EPSILON && z >= minZ - EPSILON && z <= maxZ + EPSILON;
}

export function organicSurfaceContains(surface: DistrictSurface, x: number, z: number): boolean {
  return containsBounds(surface.bounds, x, z) && (!surface.points || organicPolygonContains(surface.points, { x, z }));
}

export function sampleOrganicDistrictSurface(plan: Pick<OrganicDistrictPhysicalSurface, 'extent' | 'cellSurfaces'>, x: number, z: number):
  { readonly kind: DistrictSurface['kind']; readonly y: number; readonly isRoad: boolean } | null {
  if (!containsBounds(plan.extent, x, z)) return null;
  let sample: { kind: DistrictSurface['kind']; y: number; isRoad: boolean } = { kind: 'base', y: 0, isRoad: false };
  const cell = districtCellAt({ x, z });
  const { minX, minZ } = districtCellBounds(cell);
  const keys = [cell.i], rows = [cell.j];
  if (Math.abs(x - minX) <= EPSILON) keys.push(cell.i - 1);
  if (Math.abs(z - minZ) <= EPSILON) rows.push(cell.j - 1);
  for (const i of keys) for (const j of rows) for (const surface of plan.cellSurfaces[`${i},${j}`] ?? []) {
    if (!organicSurfaceContains(surface, x, z)) continue;
    const y = organicSurfaceY(surface, x, z);
    const isRoad = surface.kind === 'road' || surface.kind === 'junction';
    if (y > sample.y || (y === sample.y && (isRoad || sample.kind === 'base'))) sample = { kind: surface.kind, y, isRoad };
  }
  return sample;
}

interface Edge {
  readonly a: DistrictPoint;
  readonly b: DistrictPoint;
  readonly surface: DistrictSurface;
  readonly bounds: DistrictBounds;
}

function districtPhysicalBoundaries(surfaces: readonly DistrictSurface[]): DistrictElevationBoundary[] {
  const edges: Edge[] = surfaces.flatMap(surface => {
    const ring = surface.points ?? districtRectangle(surface.bounds);
    return ring.map((a, i) => {
      const b = ring[(i + 1) % ring.length];
      return { a, b, surface, bounds: districtPolygonBounds([a, b]) };
    });
  });
  const boundaries: DistrictElevationBoundary[] = [];
  for (const edge of edges) {
    const { a, b, bounds, surface } = edge;
    if (surface.y === 0) continue;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length <= EPSILON) continue;
    const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
    const at = (t: number): DistrictPoint => ({ x: a.x + t * dx, z: a.z + t * dz });
    const along = (p: DistrictPoint): number => (p.x - a.x) * dx + (p.z - a.z) * dz;
    const across = (p: DistrictPoint): number => (p.x - a.x) * dz - (p.z - a.z) * dx;
    const intervals = edges.flatMap(other => {
      const o = other.bounds;
      if (other.surface === surface || o.maxX < bounds.minX - EPSILON || o.minX > bounds.maxX + EPSILON
        || o.maxZ < bounds.minZ - EPSILON || o.minZ > bounds.maxZ + EPSILON
        || Math.abs(across(other.a)) > EPSILON || Math.abs(across(other.b)) > EPSILON) return [];
      const start = Math.max(0, along(other.b)), end = Math.min(length, along(other.a));
      return end - start > EPSILON ? [{ start, end, surface: other.surface }] : [];
    });
    const cuts = [0, length, ...intervals.flatMap(interval => [interval.start, interval.end])].sort((x, y) => x - y);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [from, to] = [cuts[i], cuts[i + 1]];
      if (to - from <= EPSILON) continue;
      const lower = intervals.find(interval => interval.start < (from + to) / 2 && interval.end > (from + to) / 2)?.surface;
      const level = (p: DistrictPoint): readonly [number, number] =>
        [lower ? organicSurfaceY(lower, p.x, p.z) : 0, organicSurfaceY(surface, p.x, p.z)];
      let start = at(from), end = at(to);
      let startY = level(start), endY = level(end);
      const first = startY[1] - startY[0], second = endY[1] - endY[0];
      if (first <= EPSILON && second <= EPSILON) continue;
      if (first * second < 0) {
        const crossing = at(from + (to - from) * first / (first - second));
        if (first < 0) { start = crossing; startY = level(crossing); }
        else { end = crossing; endY = level(crossing); }
      }
      boundaries.push({ start, end, startY, endY });
    }
  }
  return boundaries;
}

