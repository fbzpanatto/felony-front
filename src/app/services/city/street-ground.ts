import type { DistrictBounds } from '../../models/organic-district-geometry';
import type { DistrictSurface } from '../../models/organic-district-surfaces';
import { pacer } from './street-pacer';

const CELL_M = 4;
const BOUNDS_EPS = 1e-8;
const EDGE_EPS = 1e-8;
const REGISTER_PAD = 1e-6;

export interface GroundSampler {
  y: number;
  isRoad: boolean;
  sample(x: number, z: number): boolean;
}

export class StreetGround implements GroundSampler {
  /** Level and road flag of the last `sample` call that returned true. */
  y = 0;
  isRoad = false;
  private readonly cols: number;
  private readonly rows: number;
  private readonly triangles: readonly DistrictSurface[];
  private offsets = new Int32Array(0);
  private members = new Int32Array(0);
  private readonly verts: Float64Array;
  private readonly levels: Float64Array;
  private readonly road: Uint8Array;

  constructor(private readonly extent: DistrictBounds, surfaces: readonly DistrictSurface[], index = true) {
    this.cols = Math.ceil((extent.maxX - extent.minX) / CELL_M);
    this.rows = Math.ceil((extent.maxZ - extent.minZ) / CELL_M);
    const triangles = surfaces.filter(surface => surface.points?.length === 3);
    this.verts = new Float64Array(triangles.length * 6);
    this.levels = new Float64Array(triangles.length);
    this.road = new Uint8Array(triangles.length);
    this.triangles = triangles;
    if (!index) return;
    const steps = this.register();
    while (!steps.next().done);
  }

  static *build(extent: DistrictBounds, surfaces: readonly DistrictSurface[]): Generator<void, StreetGround, void> {
    const ground = new StreetGround(extent, surfaces, false);
    yield* ground.register();
    return ground;
  }

  private *register(): Generator<void, void, void> {
    const count = this.levels.length, total = this.cols * this.rows;
    const counts = new Int32Array(total + 1);
    const due = pacer();
    for (let index = 0; index < count; index++) {
      const surface = this.triangles[index];
      surface.points!.forEach(({ x, z }, corner) => { this.verts[index * 6 + corner * 2] = x; this.verts[index * 6 + corner * 2 + 1] = z; });
      this.levels[index] = surface.y;
      this.road[index] = surface.kind === 'road' || surface.kind === 'junction' ? 1 : 0;
      this.forEachCell(index, cell => { counts[cell + 1]++; });
      if (due()) yield;
    }
    for (let cell = 0; cell < total; cell++) counts[cell + 1] += counts[cell];
    const members = new Int32Array(counts[total]);
    const fill = counts.slice(0, total);
    for (let index = 0; index < count; index++) {
      this.forEachCell(index, cell => { members[fill[cell]++] = index; });
      if (due()) yield;
    }
    this.offsets = counts;
    this.members = members;
  }

  sample(x: number, z: number): boolean {
    const { extent } = this;
    if (x < extent.minX - BOUNDS_EPS || x > extent.maxX + BOUNDS_EPS || z < extent.minZ - BOUNDS_EPS || z > extent.maxZ + BOUNDS_EPS) return false;
    this.y = 0;
    this.isRoad = false;
    const col = Math.min(this.cols - 1, Math.max(0, Math.floor((x - extent.minX) / CELL_M)));
    const row = Math.min(this.rows - 1, Math.max(0, Math.floor((z - extent.minZ) / CELL_M)));
    const cell = row * this.cols + col;
    const { levels, road, members } = this;
    for (let at = this.offsets[cell]; at < this.offsets[cell + 1]; at++) {
      const index = members[at];
      if (!this.contains(index * 6, x, z)) continue;
      const level = levels[index];
      if (level > this.y) { this.y = level; this.isRoad = road[index] === 1; }
      else if (level === this.y && road[index] === 1) this.isRoad = true;
    }
    return true;
  }

  private contains(v: number, x: number, z: number): boolean {
    const { verts } = this;
    for (let corner = 0; corner < 3; corner++) {
      const a = v + corner * 2, b = v + ((corner + 1) % 3) * 2;
      const ax = verts[a], az = verts[a + 1];
      if ((verts[b] - ax) * (z - az) - (verts[b + 1] - az) * (x - ax) < -EDGE_EPS) return false;
    }
    return true;
  }

  private forEachCell(index: number, visit: (cell: number) => void): void {
    const { verts, extent } = this, v = index * 6;
    const minX = Math.min(verts[v], verts[v + 2], verts[v + 4]) - REGISTER_PAD, maxX = Math.max(verts[v], verts[v + 2], verts[v + 4]) + REGISTER_PAD;
    const minZ = Math.min(verts[v + 1], verts[v + 3], verts[v + 5]) - REGISTER_PAD, maxZ = Math.max(verts[v + 1], verts[v + 3], verts[v + 5]) + REGISTER_PAD;
    const c0 = Math.max(0, Math.floor((minX - extent.minX) / CELL_M)), c1 = Math.min(this.cols - 1, Math.floor((maxX - extent.minX) / CELL_M));
    const r0 = Math.max(0, Math.floor((minZ - extent.minZ) / CELL_M)), r1 = Math.min(this.rows - 1, Math.floor((maxZ - extent.minZ) / CELL_M));
    for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) visit(row * this.cols + col);
  }
}

export class StreetGroundSet implements GroundSampler {
  y = 0;
  isRoad = false;
  private readonly grounds = new Map<string, StreetGround>();

  add(key: string, ground: StreetGround): void {
    this.grounds.set(key, ground);
  }

  remove(key: string): void {
    this.grounds.delete(key);
  }

  sample(x: number, z: number): boolean {
    let hit = false;
    this.y = 0;
    this.isRoad = false;
    for (const ground of this.grounds.values()) {
      if (!ground.sample(x, z)) continue;
      if (!hit || ground.y > this.y) { this.y = ground.y; this.isRoad = ground.isRoad; }
      else if (ground.y === this.y && ground.isRoad) this.isRoad = true;
      hit = true;
    }
    return hit;
  }
}
