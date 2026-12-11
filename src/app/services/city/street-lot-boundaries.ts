import type { Vector2 } from 'three';
import { cross, districtCellAt, districtCellsFor, type DistrictBounds, type DistrictPoint } from '../../models/organic-district-geometry';
import { districtPolygonArea, districtPolygonBounds } from '../../models/organic-junction-layout';
import type { StreetCity } from '../../models/organic-street-city';
import type { StreetPointCm } from '../../models/organic-street-network';
import type { LocalCourtyardStreet } from '../../models/organic-street-pockets';
import { pacer } from './street-pacer';
import type { ChunkSolid } from './buckets';

interface Edge {
  readonly a: DistrictPoint;
  readonly b: DistrictPoint;
  readonly dx: number;
  readonly dz: number;
  readonly lengthSq: number;
}

interface LotBoundary {
  readonly bounds: DistrictBounds;
  readonly edges: readonly Edge[];
}

export type StreetLotBoundaries = ReadonlyMap<string, readonly LotBoundary[]>;

const EPS = 1e-7;
const meters = (ring: readonly StreetPointCm[]): DistrictPoint[] => ring.map(({ x, z }) => ({ x: x / 100, z: z / 100 }));
const delta = (a: DistrictPoint, b: DistrictPoint): DistrictPoint => ({ x: a.x - b.x, z: a.z - b.z });
const at = ({ a, dx, dz }: Edge, t: number): DistrictPoint => ({ x: a.x + dx * t, z: a.z + dz * t });

function edgesOf(ring: readonly DistrictPoint[], solidInside: boolean): Edge[] {
  const order = (districtPolygonArea(ring) > 0) === solidInside ? ring : [...ring].reverse();
  return order.flatMap((a, i) => {
    const b = order[(i + 1) % order.length]!;
    const dx = b.x - a.x, dz = b.z - a.z;
    const lengthSq = dx * dx + dz * dz;
    return lengthSq > EPS ** 2 ? [{ a, b, dx, dz, lengthSq }] : [];
  });
}

function crossesRay({ a, b, dx, dz }: Edge, x: number, z: number): boolean {
  return (a.z > z) !== (b.z > z) && x < a.x + dx * (z - a.z) / dz;
}

function contains(edges: readonly Edge[], x: number, z: number): boolean {
  let inside = false;
  for (const edge of edges) if (crossesRay(edge, x, z)) inside = !inside;
  return inside;
}

function* split(edge: Edge, rings: readonly (readonly Edge[])[]): Generator<Edge> {
  const cuts = [0, 1];
  const dir = { x: edge.dx, z: edge.dz };
  for (const ring of rings) for (const other of ring) {
    const tangent = { x: other.dx, z: other.dz };
    const offset = delta(other.a, edge.a);
    const denom = cross(dir, tangent);
    if (Math.abs(denom) <= EPS) {
      if (Math.abs(cross(offset, dir)) > EPS) continue;
      for (const { x, z } of [other.a, other.b]) {
        const t = ((x - edge.a.x) * edge.dx + (z - edge.a.z) * edge.dz) / edge.lengthSq;
        if (0 < t && t < 1) cuts.push(t);
      }
      continue;
    }
    const t = cross(offset, tangent) / denom, u = cross(offset, dir) / denom;
    if (0 < t && t < 1 && -EPS <= u && u <= 1 + EPS) cuts.push(t);
  }
  cuts.sort((a, b) => a - b);
  for (let i = 1; i < cuts.length; i++) {
    const from = cuts[i - 1]!, to = cuts[i]!;
    if ((to - from) ** 2 * edge.lengthSq <= EPS ** 2) continue;
    yield { a: at(edge, from), b: at(edge, to), dx: edge.dx * (to - from), dz: edge.dz * (to - from), lengthSq: edge.lengthSq * (to - from) ** 2 };
  }
}

function cutStreet(face: readonly Edge[], street: LocalCourtyardStreet): Edge[] {
  const road = edgesOf(meters(street.road), false), walk = edgesOf(meters(street.walk), false);
  const rings = [face, road, walk] as const;
  const solid = (x: number, z: number): boolean => contains(face, x, z) && !contains(road, x, z) && !contains(walk, x, z);
  const result = new Map<string, Edge>();
  const key = ({ x, z }: DistrictPoint): string => `${Math.round(x / EPS)},${Math.round(z / EPS)}`;
  for (const ring of rings) {
    const others = rings.filter(other => other !== ring);
    for (const edge of ring) for (const piece of split(edge, others)) {
      const { x, z } = at(piece, 0.5);
      const probe = 1e-5 / Math.sqrt(piece.lengthSq);
      const dx = -piece.dz * probe, dz = piece.dx * probe;
      if (solid(x + dx, z + dz) && !solid(x - dx, z - dz)) result.set(`${key(piece.a)}:${key(piece.b)}`, piece);
    }
  }
  return [...result.values()];
}

export function* streetLotBoundaries(city: Pick<StreetCity, 'geometry' | 'parcels'>, localStreets: ReadonlyMap<string, LocalCourtyardStreet>):
  Generator<void, StreetLotBoundaries, void> {
  const developed = new Set(city.parcels.lots.map(lot => lot.faceId));
  const cells = new Map<string, LotBoundary[]>();
  const due = pacer();
  for (const face of city.geometry.faces) {
    const street = localStreets.get(face.id);
    if (!street && !developed.has(face.id)) continue;
    const ring = meters(face.outer);
    const edges = edgesOf(ring, true);
    const boundary = { bounds: districtPolygonBounds(ring), edges: street ? cutStreet(edges, street) : edges };
    for (const { i, j } of districtCellsFor(boundary.bounds)) {
      const key = `${i},${j}`;
      const cell = cells.get(key);
      if (cell) cell.push(boundary);
      else cells.set(key, [boundary]);
    }
    if (due()) yield;
  }
  return cells;
}

export function lotBoundaryContainsSolid(cells: StreetLotBoundaries, solid: ChunkSolid, origin: DistrictPoint): boolean {
  const x = origin.x + solid.x, z = origin.z + solid.z;
  const { i, j } = districtCellAt({ x, z });
  const cell = cells.get(`${i},${j}`);
  if (!cell) return false;

  const c = Math.cos(solid.yaw ?? 0), s = Math.sin(solid.yaw ?? 0);
  const hw = solid.hw + EPS, hd = solid.hd + EPS;
  const reachX = Math.abs(c) * hw + Math.abs(s) * hd, reachZ = Math.abs(s) * hw + Math.abs(c) * hd;
  return cell.some(({ bounds, edges }) => {
    if (x - reachX <= bounds.minX || x + reachX >= bounds.maxX ||
        z - reachZ <= bounds.minZ || z + reachZ >= bounds.maxZ || !contains(edges, x, z)) return false;

    // A concave boundary or courtyard can enter a box whose center and corners are all in the lot.
    return edges.every(({ a, b }) => {
      const ax = a.x - x, az = a.z - z, bx = b.x - x, bz = b.z - z;
      const u0 = c * ax - s * az, v0 = s * ax + c * az, u1 = c * bx - s * bz, v1 = s * bx + c * bz;
      if (Math.min(u0, u1) > hw || Math.max(u0, u1) < -hw ||
          Math.min(v0, v1) > hd || Math.max(v0, v1) < -hd) return true;
      const du = u1 - u0, dv = v1 - v0;
      return Math.abs(u0 * dv - v0 * du) > Math.abs(dv) * hw + Math.abs(du) * hd;
    });
  });
}

export class StreetLotContact {
  private push = 0;
  private nx = 0;
  private nz = 0;

  reset(): void {
    this.push = 0;
  }

  test({ bounds, edges }: LotBoundary, x: number, z: number, radius: number): void {
    if (x + radius < bounds.minX || x - radius > bounds.maxX || z + radius < bounds.minZ || z - radius > bounds.maxZ) return;
    const inside = contains(edges, x, z);
    let distanceSq = inside ? Infinity : radius * radius, closest: Edge | undefined, dx = 0, dz = 0;
    for (const edge of edges) {
      if (!inside && (x + radius < Math.min(edge.a.x, edge.b.x) || x - radius > Math.max(edge.a.x, edge.b.x) ||
          z + radius < Math.min(edge.a.z, edge.b.z) || z - radius > Math.max(edge.a.z, edge.b.z))) continue;
      const ax = x - edge.a.x, az = z - edge.a.z;
      const t = Math.max(0, Math.min(1, (ax * edge.dx + az * edge.dz) / edge.lengthSq));
      const ex = ax - edge.dx * t, ez = az - edge.dz * t;
      const sq = ex * ex + ez * ez;
      if (sq >= distanceSq) continue;
      distanceSq = sq;
      closest = edge;
      dx = ex;
      dz = ez;
    }
    if (!closest) return;
    const distance = Math.sqrt(distanceSq);
    const signedDistance = inside ? -distance : distance;
    const push = radius - signedDistance;
    if (push <= this.push) return;
    this.push = push;
    if (distance > EPS) {
      this.nx = dx / signedDistance;
      this.nz = dz / signedDistance;
    } else {
      const length = Math.sqrt(closest.lengthSq);
      this.nx = closest.dz / length;
      this.nz = -closest.dx / length;
    }
  }

  apply(pos: Vector2, out: Vector2): Vector2 | null {
    if (this.push <= 0) return null;
    pos.x += this.push * this.nx;
    pos.y += this.push * this.nz;
    return out.set(this.nx, this.nz);
  }
}
