import * as THREE from 'three';
import { clipDistrictBounds, frameBounds, framePoint, type DistrictBounds, type DistrictPoint } from '../../models/organic-district-geometry';
import { organicSurfaceY, type DistrictElevationBoundary, type DistrictSurface, type OrganicDistrictPhysicalSurface } from '../../models/organic-district-surfaces';
import { DISTRICT_ROAD_PROFILES } from '../../models/organic-district-roads';
import type { OrganicDistrictPlan } from '../../models/organic-district';
import { PILOT_TILE_M } from '../graphics/pilot-art';
import { joinSurfaceEdges, type SurfaceBatch } from './surface-seams';
import { drain, pacer } from './street-pacer';

type Stripe = readonly [DistrictPoint, DistrictPoint, DistrictPoint, DistrictPoint];
export interface Paint { readonly material: string; readonly points: readonly DistrictPoint[]; readonly stripe?: Stripe }

// Use the original edges so clipping at chunk boundaries never restarts the gradient.
function stripeU([a, b, c, d]: Stripe, x: number, z: number): number {
  const left = Math.abs((b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x));
  const right = Math.abs((c.x - d.x) * (z - d.z) - (c.z - d.z) * (x - d.x));
  return left + right > 0 ? left / (left + right) : 0.5;
}

interface Vertex extends DistrictPoint { readonly y: number }
const EPSILON = 1e-8;
const PAINT_Y = 0.012;
const SURFACE_MATERIAL: Readonly<Record<DistrictSurface['finish'], string>> = {
  asphalt: 'pilotAsphaltTile', paving: 'pilotPave', grass: 'pilotGrass',
};

const corners = ({ minX, maxX, minZ, maxZ }: DistrictBounds): readonly DistrictPoint[] => [
  { x: minX, z: minZ }, { x: minX, z: maxZ }, { x: maxX, z: maxZ }, { x: maxX, z: minZ },
];

function subtract(bounds: DistrictBounds, cut: DistrictBounds): DistrictBounds[] {
  const b = clipDistrictBounds(bounds, cut);
  if (!b) return [bounds];
  return [
    { ...bounds, maxX: b.minX }, { ...bounds, minX: b.maxX },
    { ...b, minZ: bounds.minZ, maxZ: b.minZ }, { ...b, minZ: b.maxZ, maxZ: bounds.maxZ },
  ].filter(p => p.maxX - p.minX > EPSILON && p.maxZ - p.minZ > EPSILON);
}

export { organicSurfaceY, type DistrictSurface } from '../../models/organic-district-surfaces';

const YELLOW_HALF_WIDTH = 0.065;

export function organicDistrictPaint(district: OrganicDistrictPlan, physical: OrganicDistrictPhysicalSurface, joinElbows = false): Paint[] {
  const elbows = joinElbows ? physical.layouts.filter(({ nodeId, elbow }) => elbow && district.roads
    .filter(road => road.start.id === nodeId || road.end.id === nodeId).every(road => road.profileId === DISTRICT_ROAD_PROFILES.twoWay)) : [];
  const roads = new Map(district.roads.map(road => [road.id, road]));
  const overlays = district.reservations.filter(part => part.kind === 'crossing' || part.kind === 'stop-line');
  const paint: Paint[] = [];
  for (const { kind, sourceId, bounds } of overlays) {
    if (kind === 'stop-line') {
      paint.push({ material: 'pilotPaintWhite', points: corners(bounds) });
      continue;
    }
    const road = roads.get(sourceId)!;
    const alongX = road.tangent.x !== 0;
    const [lo, hi] = alongX ? [bounds.minZ, bounds.maxZ] : [bounds.minX, bounds.maxX];
    const count = Math.floor((hi - lo) / 0.6);
    const spacing = (hi - lo) / count;
    for (let i = 0; i < count; i++) {
      const center = lo + (i + 0.5) * spacing;
      const stripe = alongX ? { ...bounds, minZ: center - 0.17, maxZ: center + 0.17 }
        : { ...bounds, minX: center - 0.17, maxX: center + 0.17 };
      paint.push({ material: 'pilotPaintWhite', points: corners(stripe) });
    }
  }
  for (const road of district.roads) {
    if (road.profileId === DISTRICT_ROAD_PROFILES.twoWay) {
      const inset = (node: string) => district.descriptor.recipe.junctionHalfWidth
        + (elbows.some(elbow => elbow.nodeId === node) ? 0 : 0.4);
      let center = [frameBounds(road.start, road.tangent, inset(road.start.id), road.length - inset(road.end.id), -YELLOW_HALF_WIDTH, YELLOW_HALF_WIDTH)];
      for (const { bounds } of overlays) center = center.flatMap(part => subtract(part, bounds));
      paint.push(...center.map(bounds => ({ material: 'pilotPaintYellow', points: corners(bounds) })));
    } else {
      const lane = district.lanes.find(item => item.roadId === road.id)!;
      const middle = { x: (lane.from.x + lane.to.x) / 2, z: (lane.from.z + lane.to.z) / 2 };
      const tangent = lane.fromTangent;
      const arrow = [[-1.5, -0.18], [-1.5, 0.18], [0, 0.18], [0, 0.6], [1.5, 0], [0, -0.6], [0, -0.18]];
      const points = arrow.map(([u, v]) => framePoint(middle, tangent, u, v));
      paint.push({ material: 'pilotPaintWhite', points: [points[0], points[1], points[2], points[6]] });
      paint.push({ material: 'pilotPaintWhite', points: [points[3], points[4], points[5]] });
    }
  }
  for (const { elbow, apron } of elbows) {
    if (!elbow) continue;
    const edges = elbow.map(({ point, outward }) => [-YELLOW_HALF_WIDTH, YELLOW_HALF_WIDTH].map(offset =>
      ({ x: point.x + offset * outward.x, z: point.z + offset * outward.z })));
    for (const [i, [a, b]] of edges.slice(1).entries()) {
      const points = clipPaint([edges[i][0], a, b, edges[i][1]], apron);
      if (points.length >= 3) paint.push({ material: 'pilotPaintYellow', points });
    }
  }
  return paint;
}

export function clipPaint(points: readonly DistrictPoint[], bounds: DistrictBounds): readonly DistrictPoint[] {
  const edges = [['x', bounds.minX, 1], ['x', bounds.maxX, -1], ['z', bounds.minZ, 1], ['z', bounds.maxZ, -1]] as const;
  for (const [axis, bound, sign] of edges) {
    const clipped: DistrictPoint[] = [];
    let a = points[points.length - 1];
    for (const b of points) {
      const aInside = sign * (a[axis] - bound) >= 0;
      const bInside = sign * (b[axis] - bound) >= 0;
      if (aInside !== bInside) {
        const t = (bound - a[axis]) / (b[axis] - a[axis]);
        clipped.push({ x: a.x + t * (b.x - a.x), z: a.z + t * (b.z - a.z), [axis]: bound });
      }
      if (bInside) clipped.push(b);
      a = b;
    }
    points = clipped;
    if (points.length === 0) break;
  }
  return points;
}

export interface SurfaceLift {
  readonly box: DistrictBounds;
  at(x: number, z: number): number;
}

const LIFT_GRID_M = 2;
const OPEN = Infinity;
type Ring = readonly DistrictPoint[];

function pointsBounds(points: Ring): DistrictBounds {
  return { minX: Math.min(...points.map(p => p.x)), maxX: Math.max(...points.map(p => p.x)), minZ: Math.min(...points.map(p => p.z)), maxZ: Math.max(...points.map(p => p.z)) };
}

const overlaps = (a: DistrictBounds, b: DistrictBounds): boolean => a.maxX >= b.minX && a.minX <= b.maxX && a.maxZ >= b.minZ && a.minZ <= b.maxZ;

function liftGrid({ minX, maxX, minZ, maxZ }: DistrictBounds): DistrictBounds {
  return { minX: Math.floor(minX / LIFT_GRID_M) * LIFT_GRID_M, maxX: Math.ceil(maxX / LIFT_GRID_M) * LIFT_GRID_M, minZ: Math.floor(minZ / LIFT_GRID_M) * LIFT_GRID_M, maxZ: Math.ceil(maxZ / LIFT_GRID_M) * LIFT_GRID_M };
}

function memoizeLift(lift: SurfaceLift): SurfaceLift & { readonly grid: DistrictBounds } {
  const rows = new Map<number, Map<number, number>>();
  return {
    box: lift.box,
    grid: liftGrid(lift.box),
    at(x, z) {
      let row = rows.get(z);
      if (!row) {
        row = new Map();
        rows.set(z, row);
      }
      const hit = row.get(x);
      if (hit !== undefined) return hit;
      const height = lift.at(x, z);
      row.set(x, height);
      return height;
    },
  };
}

function gridPieces(points: Ring, lift: (SurfaceLift & { readonly grid: DistrictBounds }) | null): readonly Ring[] {
  if (!lift || !overlaps(pointsBounds(points), lift.box)) return [points];
  const { grid } = lift;
  const inside = clipPaint(points, grid);
  const found: Ring[] = [
    clipPaint(points, { minX: -OPEN, maxX: grid.minX, minZ: -OPEN, maxZ: OPEN }),
    clipPaint(points, { minX: grid.maxX, maxX: OPEN, minZ: -OPEN, maxZ: OPEN }),
    clipPaint(points, { minX: grid.minX, maxX: grid.maxX, minZ: -OPEN, maxZ: grid.minZ }),
    clipPaint(points, { minX: grid.minX, maxX: grid.maxX, minZ: grid.maxZ, maxZ: OPEN }),
  ];
  if (inside.length >= 3) {
    const b = pointsBounds(inside);
    const flat = (x: number, z: number): boolean => lift.at(x, z) === 0 &&
      lift.at(x + LIFT_GRID_M, z) === 0 && lift.at(x, z + LIFT_GRID_M) === 0 &&
      lift.at(x + LIFT_GRID_M, z + LIFT_GRID_M) === 0 && lift.at(x + LIFT_GRID_M / 2, z + LIFT_GRID_M / 2) === 0;
    for (let gz = Math.floor(b.minZ / LIFT_GRID_M); gz * LIFT_GRID_M < b.maxZ; gz++) {
      const minZ = gz * LIFT_GRID_M, maxZ = minZ + LIFT_GRID_M;
      let runFrom: number | null = null;
      const flush = (until: number): void => {
        if (runFrom === null) return;
        found.push(clipPaint(inside, { minX: runFrom, maxX: until, minZ, maxZ }));
        runFrom = null;
      };
      let gx = Math.floor(b.minX / LIFT_GRID_M);
      for (; gx * LIFT_GRID_M < b.maxX; gx++) {
        const minX = gx * LIFT_GRID_M;
        if (flat(minX, minZ)) { runFrom ??= minX; continue; }
        flush(minX);
        found.push(clipPaint(inside, { minX, maxX: minX + LIFT_GRID_M, minZ, maxZ }));
      }
      flush(gx * LIFT_GRID_M);
    }
  }
  return found.filter(piece => piece.length >= 3);
}

export function organicSurfaceGeometry(slices: readonly DistrictSurface[], boundaries: readonly DistrictElevationBoundary[], paint: readonly Paint[],
  cell: DistrictBounds, origin: DistrictPoint, surfaceLift: SurfaceLift | null = null): ReadonlyMap<string, THREE.BufferGeometry> {
  return drain(organicSurfaceGeometrySteps(slices, boundaries, paint, cell, origin, surfaceLift));
}

export function* organicSurfaceGeometrySteps(slices: readonly DistrictSurface[], boundaries: readonly DistrictElevationBoundary[], paint: readonly Paint[],
  cell: DistrictBounds, origin: DistrictPoint, surfaceLift: SurfaceLift | null = null): Generator<void, ReadonlyMap<string, THREE.BufferGeometry>, void> {
  const due = pacer();
  const batches = new Map<string, SurfaceBatch>();
  const lift = surfaceLift && memoizeLift(surfaceLift);
  const a = new THREE.Vector3(), normal = new THREE.Vector3(), edge = new THREE.Vector3();
  function polygon(material: string, v: readonly Vertex[], vertical = false, parcelPaving = false, stripe?: Stripe): void {
    if (v.length < 3) return;
    let batch = batches.get(material);
    if (!batch) {
      batch = { vertices: [], normals: [], uv: [], indices: [] };
      batches.set(material, batch);
    }
    const start = batch.vertices.length / 3;
    a.set(v[0].x, v[0].y, v[0].z);
    normal.set(0, 0, 0);
    for (let i = 1; i < v.length - 1 && normal.lengthSq() === 0; i++) {
      const b = v[i], c = v[i + 1];
      normal.set(b.x, b.y, b.z).sub(a).cross(edge.set(c.x, c.y, c.z).sub(a));
    }
    if (normal.lengthSq() < EPSILON ** 2) return;
    normal.normalize();
    const flip = !vertical && normal.y < 0;
    if (flip) normal.negate();
    const tile = PILOT_TILE_M[material] ?? 1;
    for (const { x, y, z } of v) {
      batch.vertices.push(x - origin.x, y, z - origin.z);
      batch.normals.push(normal.x, normal.y, normal.z);
      if (stripe) batch.uv.push(stripeU(stripe, x, z), 0.5);
      else if (material === 'pilotPaintYellow') batch.uv.push(0.5, 0.5);
      else if (parcelPaving) batch.uv.push(z / tile * 1.5, -x / tile * 1.5);
      else batch.uv.push(vertical ? (Math.abs(normal.x) > 0.5 ? z : x) / tile : x / tile, vertical ? y : z / tile);
    }
    for (let i = 1; i < v.length - 1; i++) batch.indices.push(start, start + (flip ? i + 1 : i), start + (flip ? i : i + 1));
  }

  const raised = (x: number, z: number): number => lift?.at(x, z) ?? 0;
  for (const surface of slices) {
    const parcelPaving = surface.kind === 'parcel' && surface.finish === 'paving';
    for (const piece of gridPieces(surface.points ?? corners(surface.bounds), lift)) {
      polygon(SURFACE_MATERIAL[surface.finish], piece.map(p => ({ ...p, y: organicSurfaceY(surface, p.x, p.z) + raised(p.x, p.z) })), false, parcelPaving);
      if (due()) yield;
    }
  }
  yield;
  yield* joinSurfaceEdges([...batches.values()]);
  yield;
  for (const line of paint) {
    for (const piece of gridPieces(clipPaint(line.points, cell), lift)) {
      polygon(line.material, piece.map(p => ({ ...p, y: PAINT_Y + raised(p.x, p.z) })), false, false, line.stripe);
      if (due()) yield;
    }
  }
  for (const boundary of boundaries) {
    for (const piece of curbPieces(boundaryInCell(boundary, cell), lift)) {
      polygon('pilotCurb', piece, true);
      if (due()) yield;
    }
  }
  yield;

  return new Map([...batches].filter(([, batch]) => batch.indices.length > 0).map(([material, batch]) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(batch.vertices, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(batch.normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(batch.uv, 2));
    geo.setIndex(batch.indices);
    return [material, geo];
  }));
}

function curbPieces(quad: readonly Vertex[], lift: SurfaceLift | null): readonly (readonly Vertex[])[] {
  if (!lift || quad.length === 0) return quad.length ? [quad] : [];
  const [a0, a1, b1, b0] = quad as readonly [Vertex, Vertex, Vertex, Vertex];
  if (!overlaps(pointsBounds([a0, b0]), lift.box)) return [quad];
  const count = Math.max(1, Math.ceil(Math.hypot(b0.x - a0.x, b0.z - a0.z) / LIFT_GRID_M));
  const at = (from: Vertex, to: Vertex, t: number): Vertex => {
    const x = from.x + (to.x - from.x) * t, z = from.z + (to.z - from.z) * t;
    return { x, z, y: from.y + (to.y - from.y) * t + lift.at(x, z) };
  };
  return Array.from({ length: count }, (_, k) => [at(a0, b0, k / count), at(a1, b1, k / count), at(a1, b1, (k + 1) / count), at(a0, b0, (k + 1) / count)]);
}

function boundaryInCell({ start, end, startY, endY }: DistrictElevationBoundary, cell: DistrictBounds): Vertex[] {
  const dx = end.x - start.x, dz = end.z - start.z;
  const cuts = [[start.x, dx, -dz, cell.minX, cell.maxX], [start.z, dz, dx, cell.minZ, cell.maxZ]];
  let first = 0, last = 1;
  for (const [origin, delta, inward, min, max] of cuts) {
    if (Math.abs(delta) <= EPSILON) {
      if (origin < min - EPSILON || origin > max + EPSILON || (origin <= min + EPSILON && inward < 0)
        || (origin >= max - EPSILON && inward > 0)) return [];
      continue;
    }
    const lo = (min - origin) / delta, hi = (max - origin) / delta;
    first = Math.max(first, Math.min(lo, hi));
    last = Math.min(last, Math.max(lo, hi));
  }
  if (last - first <= EPSILON) return [];
  const vertex = (t: number, level: 0 | 1): Vertex => ({
    x: start.x + dx * t, z: start.z + dz * t, y: startY[level] + (endY[level] - startY[level]) * t,
  });
  return [vertex(first, 0), vertex(first, 1), vertex(last, 1), vertex(last, 0)];
}
