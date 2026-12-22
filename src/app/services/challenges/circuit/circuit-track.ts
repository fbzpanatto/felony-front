import { MathUtils } from 'three';
import type { Vehicle } from '../../../models/vehicle';
import { roadImpact } from '../../game/world-hit';
import { TownBarriers } from '../../places/campos-town/town-walls';
import { supportAxles } from '../../places/real-road/axle-support';
import { railCellKey } from '../../places/real-road/road-rails';
import type { Course, Point } from '../course';
import { mountainOrigin } from '../mountain/campos-data';
import { Ground, surfaceAt, terrainHeight, type CircuitPack } from './circuit-pack';
import type { SuspensionPhysics } from '../../suspension-physics';
import { TyreContact } from '../tyre-contact';
import { apronWidths, edgeDistances, kerbHeight, kerbProfile, kerbSections, STRIPE_LENGTH } from './circuit-kerbs';

export const circuitOrigin = mountainOrigin;
const CELL = 16;
const TYRE_CELL = 4;
const TYRE_REACH = 10;
const BLEND = 2.5;
const GATE_SPACING = 20;

/** A polyline of stations with left normals, indexed for nearest-segment queries in world space. */
export class Strip {
  readonly x: Float64Array;
  readonly z: Float64Array;
  readonly nx: Float64Array;
  readonly nz: Float64Array;
  private readonly cells = new Map<number, number[]>();
  private readonly near = new Map<number, number[]>();

  constructor(centre: readonly (readonly [number, number])[], readonly y: readonly number[], readonly left: readonly number[],
    readonly right: readonly number[], readonly closed: boolean, readonly camber?: readonly number[]) {
    const n = centre.length;
    this.x = new Float64Array(n);
    this.z = new Float64Array(n);
    this.nx = new Float64Array(n);
    this.nz = new Float64Array(n);
    centre.forEach(([x, z], i) => {
      this.x[i] = circuitOrigin.x + x;
      this.z[i] = circuitOrigin.z + z;
    });
    for (let i = 0; i < n; i++) {
      const a = closed ? (i + n - 1) % n : Math.max(0, i - 1), b = closed ? (i + 1) % n : Math.min(n - 1, i + 1);
      const tx = this.x[b] - this.x[a], tz = this.z[b] - this.z[a], len = Math.hypot(tx, tz);
      this.nx[i] = tz / len;
      this.nz[i] = -tx / len;
    }
    for (let i = 0; i < this.segments; i++) {
      this.indexSegment(i, this.cells, CELL, Math.max(left[i], right[i]) + 30);
      if (closed) this.indexSegment(i, this.near, TYRE_CELL, TYRE_REACH);
    }
  }

  private indexSegment(i: number, cells: Map<number, number[]>, size: number, reach: number) {
    const j = this.next(i);
    const x0 = Math.floor((Math.min(this.x[i], this.x[j]) - reach) / size), x1 = Math.floor((Math.max(this.x[i], this.x[j]) + reach) / size);
    const z0 = Math.floor((Math.min(this.z[i], this.z[j]) - reach) / size), z1 = Math.floor((Math.max(this.z[i], this.z[j]) + reach) / size);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const key = railCellKey(cx, cz);
      const bucket = cells.get(key);
      if (bucket) bucket.push(i); else cells.set(key, [i]);
    }
  }

  get segments(): number { return this.closed ? this.x.length : this.x.length - 1; }
  next(i: number): number { return (i + 1) % this.x.length; }

  /** Nearest segment, fraction along it and signed lateral offset (positive to the left of travel). */
  locate(x: number, z: number) {
    if (this.closed) {
      const local = this.near.get(railCellKey(Math.floor(x / TYRE_CELL), Math.floor(z / TYRE_CELL)));
      if (local) {
        const hit = this.project(x, z, local, TYRE_REACH ** 2);
        if (hit) return hit;
      }
    }
    const bucket = this.cells.get(railCellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!bucket) return null;
    return this.project(x, z, bucket, Infinity);
  }

  private project(x: number, z: number, bucket: number[], best: number) {
    let index = -1, frac = 0;
    for (const i of bucket) {
      const j = this.next(i), dx = this.x[j] - this.x[i], dz = this.z[j] - this.z[i];
      const t = MathUtils.clamp(((x - this.x[i]) * dx + (z - this.z[i]) * dz) / (dx * dx + dz * dz), 0, 1);
      const d = (x - this.x[i] - t * dx) ** 2 + (z - this.z[i] - t * dz) ** 2;
      if (d < best) {
        best = d;
        index = i;
        frac = t;
      }
    }
    if (index < 0) return null;
    // Locate the same cross-section as the mesh, including the fan on the outside of a bend.
    const along = (i: number) => (z - this.z[i]) * this.nx[i] - (x - this.x[i]) * this.nz[i];
    if (along(index) < -1e-8) {
      if (!this.closed && index === 0) return null;
      index = (index + this.x.length - 1) % this.x.length;
    } else if (along(this.next(index)) > 1e-8) {
      if (!this.closed && index === this.segments - 1) return null;
      index = this.next(index);
    }
    const j = this.next(index), a = along(index), b = along(j);
    if (a > b) frac = MathUtils.clamp(a / (a - b), 0, 1);
    const lerp = (v: ArrayLike<number>) => v[index] + frac * (v[j] - v[index]);
    const cx = lerp(this.x), cz = lerp(this.z);
    const nx = lerp(this.nx), nz = lerp(this.nz);
    const lateral = ((x - cx) * nx + (z - cz) * nz) / (nx * nx + nz * nz);
    const edge = lateral >= 0 ? lerp(this.left) : lerp(this.right);
    const centre = lerp(this.y) + (this.camber ? lerp(this.camber) * MathUtils.clamp(lateral, -lerp(this.right), lerp(this.left)) : 0);
    return { index, frac, lateral, outside: Math.abs(lateral) - edge, height: circuitOrigin.y + centre, grade: (this.y[j] - this.y[index]) / Math.hypot(this.x[j] - this.x[index], this.z[j] - this.z[index]) };
  }

  point(i: number, lateral = 0): Point {
    return [this.x[i] + this.nx[i] * lateral, this.z[i] + this.nz[i] * lateral];
  }

  height(i: number, lateral: number): number {
    return circuitOrigin.y + this.y[i] + (this.camber?.[i] ?? 0) * lateral;
  }
}

export function circuitRoute(pack: CircuitPack) {
  const t = pack.track;
  const track = new Strip(t.centre, t.y, t.left, t.right, true, t.camber);
  const pit = new Strip(t.pit.centre, t.pit.y, t.pit.left, t.pit.right, false, t.pit.camber);
  const section = (side: 'left' | 'right') => {
    const kerb = kerbSections(t.kerbs[side], t.step, track.segments);
    const apronWidth = apronWidths(track[side], t.walls[side], kerb.width);
    return { ...kerb, apronWidth, distance: edgeDistances(track, side) };
  };
  const kerbs = { left: section('left'), right: section('right') };
  const terrain = (x: number, z: number) => circuitOrigin.y + terrainHeight(pack, x - circuitOrigin.x, z - circuitOrigin.z);

  function runoff(x: number, z: number): Ground {
    const ground = surfaceAt(pack, x - circuitOrigin.x, z - circuitOrigin.z);
    return ground === Ground.Asphalt ? Ground.Paved : ground;
  }

  function surfaceSample(x: number, z: number, patch = 0) {
    const main = track.locate(x, z);
    const lane = main && main.outside <= 0 ? null : pit.locate(x, z);
    const road = !lane || (main && main.outside <= lane.outside) ? main : lane;
    if (!road) return { height: terrain(x, z), offset: Infinity, radius: 0, along: 0, grade: 0, onTrack: false, rise: 0, stripe: -1, finish: runoff(x, z) };
    const deck = road === lane && main ? MathUtils.lerp(main.height, road.height, MathUtils.smoothstep(main.outside, 0, BLEND)) : road.height;
    let rise = 0, stripe = -1, finish = Ground.Asphalt;
    if (road === main && road.outside > -patch) {
      const { index: i, frac, outside } = road, j = track.next(i);
      const edge = road.lateral > 0 ? kerbs.left : kerbs.right;
      const peak = (edge.width[i] || edge.width[j]) * kerbProfile[2][0];
      const contact = MathUtils.clamp(peak, outside - patch, outside + patch);
      rise = kerbHeight(edge, i, j, frac, contact);
      if (rise) {
        stripe = MathUtils.lerp(edge.distance[i], edge.distance[i + 1], frac) / STRIPE_LENGTH;
        finish = Ground.Kerb;
      } else if (outside > 0) {
        const apron = MathUtils.lerp(edge.apronWidth[i], edge.apronWidth[j], frac);
        finish = outside <= apron ? Ground.Paint : runoff(x, z);
      }
    } else if (road.outside > 0) finish = runoff(x, z);
    const verge = Math.max(0, road.outside - (road === main ? 1.65 : 0));
    const bank = .09 * verge + .65 * Math.max(0, verge - 5);
    const height = deck + rise + (verge ? MathUtils.clamp(terrain(x, z) - deck, -bank, bank) * MathUtils.smoothstep(verge, 0, BLEND) : 0);
    const along = road === main ? (road.index + road.frac) * t.step : 0;
    return { height, offset: Math.abs(road.lateral), radius: Math.abs(road.lateral) - road.outside, along, grade: road.grade, onTrack: road === main && road.outside <= 0, rise, stripe, finish };
  }

  const ground = { groundY: (x: number, z: number) => surfaceSample(x, z).height };
  function support(car: Vehicle) {
    supportAxles(ground, car, 2 * car.halfLen, .08);
  }

  const rails = new TownBarriers();
  for (const [offsets, sign] of [[t.walls.left, 1], [t.walls.right, -1]] as const) {
    for (let i = 0; i < offsets.length; i++) {
      const j = (i + 1) % offsets.length, a = offsets[i], b = offsets[j];
      if (a === null || b === null) continue;
      const [x0, z0] = track.point(i, sign * a), [x1, z1] = track.point(j, sign * b);
      rails.add(x0, z0, x1, z1);
    }
  }
  const collide = roadImpact(rails);

  const startIndex = Math.round(t.start / t.step), count = track.x.length, every = Math.round(GATE_SPACING / t.step);
  const gates: Point[] = [];
  for (let k = every; k < count; k += every) gates.push(track.point((startIndex + k) % count));
  gates.push(track.point(startIndex));
  const course: Course = {
    name: 'Interlagos', goal: 'Volta completa em Interlagos.', length: t.length, targets: [1, 2, 3],
    start: track.point(startIndex), gates, gateWidths: gates.map(() => 60),
  };
  const heights = [course.start, ...gates].map(([x, z]) => surfaceSample(x, z).height);

  function telemetry(x: number, z: number, car?: Vehicle) {
    const road = surfaceSample(x, z);
    const altitude = (y: number) => Math.round(pack.track.altitude + y - circuitOrigin.y);
    if (!road.onTrack) return car ? { km: null, altitude: altitude(car.roadY), grade: car.roadGrade * 100 } : null;
    return { km: road.along / 1000, altitude: altitude(road.height), grade: road.grade * 100 };
  }

  const createContact = (car: Vehicle, suspension?: SuspensionPhysics) => new TyreContact(car, surfaceSample, { suspension });
  return { pack, track, pit, kerbs, rails, course, heights, surfaceSample, support, createContact, collide, telemetry, terrain, gutterProbe: undefined };
}

export type CircuitRoute = ReturnType<typeof circuitRoute>;
