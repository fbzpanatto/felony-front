import { supportAxles } from '../real-road/axle-support';
import { WORKS_HALF_WIDTH, WORKS_Z } from './sp070-closure';
import { MathUtils, type Vector2 } from 'three';
import { streetTileContract } from '../../../models/organic-street-region';
import { TILE_DEPTH_M, TILE_WIDTH_M } from '../../../models/world-descriptor';
import type { Vehicle } from '../../../models/vehicle';
import { EDGE_INSET, LANE_WIDTH, RAIL_OFFSET, realRoadSteps, ROAD_BED_M, roadChunks, type RealRoad, type RoadPoint } from '../real-road/real-road';
import type { Sp070Carriageway, Sp070Pack, Sp070Section } from './sp070-pack';
import { sectionAt, sp070Sites, type Sp070Sites } from './sp070-sites';
import { sp070UTurn, type Sp070UTurn } from './sp070-uturn';

export const SP070_LABEL = 'SP-070';
export const HALF_TILE_W = TILE_WIDTH_M / 2;
export const HALF_TILE_D = TILE_DEPTH_M / 2;

const TAPER_M_PER_LANE = 60;
const LEAD_START_Z = -1627;
const LEAD_STEP_M = 10;
const LEAD_HALF_GAP = 0.35;
const LEAD_OFFSET = LANE_WIDTH + EDGE_INSET + RAIL_OFFSET + LEAD_HALF_GAP;
const RAIL_CELL = 32;
const RAIL_REACH_M = 8;
const RAIL_BEHIND_M = 2.5;
const MEDIAN_MAX_M = 40;

type Plan = { x: number; y: number };

interface RailSegment { x: number; z: number; dx: number; dz: number; lengthSq: number; nx: number; nz: number; previous?: number }

export interface Sp070Frame {
  readonly road: RealRoad;
  readonly stations: readonly number[];
  readonly sections: readonly Sp070Section[];
}

export interface Sp070Road {
  readonly pair: RealRoad;
  readonly frames: Readonly<Record<Sp070Carriageway, Sp070Frame>>;
  readonly chunks: ReturnType<typeof roadChunks>;
  readonly uturn: Sp070UTurn;
  readonly reverseTurn?: Sp070UTurn;
  readonly townLoopCm?: readonly number[][];
  readonly sites: Sp070Sites;
  sample(x: number, z: number): ReturnType<RealRoad['sample']>;
  onRoad(x: number, z: number): boolean;
  covers(x: number, z: number): boolean;
  groundY(x: number, z: number): number | null;
  support(v: Vehicle): void;
  collide(pos: Plan, radius: number, out: Vector2, twoSided?: boolean): boolean;
}

export function sp070ExitX(seed: string): number {
  return streetTileContract(seed, 0, -4).north / 100;
}

function leadIn(anchor: RoadPoint, city: RoadPoint): RoadPoint[] {
  const length = Math.hypot(anchor[0] - city[0], anchor[1] - city[1]);
  const count = Math.max(1, Math.ceil(length / LEAD_STEP_M));
  return Array.from({ length: count }, (_, k): RoadPoint => {
    const t = k / count;
    return [MathUtils.lerp(city[0], anchor[0], MathUtils.smoothstep(t, 0, 1)), MathUtils.lerp(city[1], anchor[1], t)];
  });
}

function cumulative(points: readonly RoadPoint[], from: RoadPoint, start: number): number[] {
  let previous = from, total = start;
  return points.map(p => {
    total += Math.hypot(p[0] - previous[0], p[1] - previous[1]);
    previous = p;
    return total;
  });
}

export function runToEnd<T>(steps: Generator<void, T, void>): T {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

interface CarriagewayPlan {
  readonly points: RoadPoint[];
  readonly heights: number[];
  readonly stations: number[];
  readonly sections: Sp070Section[];
  readonly marks: (readonly number[])[];
}

function planCarriageway(pack: Sp070Pack, c: Sp070Carriageway, exitX: number): CarriagewayPlan {
  const axis = pack.axes[c], east = c === 'e';
  const axisPoints: RoadPoint[] = [], axisHeights: number[] = [], axisStations: number[] = [];
  for (let i = 0; i < axis.count; i++) {
    axisPoints.push([axis.points[i * 3]!, axis.points[i * 3 + 2]!]);
    axisHeights.push(axis.points[i * 3 + 1]!);
    axisStations.push(axis.stations?.[i] ?? (i === axis.count - 1 ? axis.lengthM : i * axis.stepM));
  }
  const city: RoadPoint = [exitX + (east ? LEAD_OFFSET : -LEAD_OFFSET), LEAD_START_Z];
  const lead = leadIn(east ? axisPoints[0]! : axisPoints[axis.count - 1]!, city);
  const n = lead.length;
  let points: RoadPoint[], heights: number[], stations: number[], shift = 0;
  if (east) {
    const stationsLead = cumulative(lead, lead[0]!, 0);
    shift = cumulative([axisPoints[0]!], lead[n - 1]!, stationsLead[n - 1]!)[0]!;
    points = [...lead, ...axisPoints];
    stations = [...stationsLead, ...axisStations.map(s => s + shift)];
    heights = [...lead.map(() => 0), ...axisHeights];
  } else {
    const back = [...lead].reverse();
    points = [...axisPoints, ...back];
    stations = [...axisStations, ...cumulative(back, axisPoints[axis.count - 1]!, axis.lengthM)];
    heights = [...axisHeights, ...back.map(() => 0)];
  }
  const sections = axis.sections.map((s, i) => ({ ...s, fromIndex: east && i ? s.fromIndex + n : s.fromIndex }));
  const marks = axis.kmMarks.map(([m, km]): readonly number[] => [m + shift, km]).sort((p, q) => p[0]! - q[0]!);
  return { points, heights, stations, sections, marks };
}

/** Builds one carriageway with its lead-in to the city exit; the eastbound one must receive the westbound terrain as `heightAt`. */
export function* buildCarriageway(pack: Sp070Pack, c: Sp070Carriageway, exitX: number, heightAt: (x: number, z: number) => number): Generator<void, RealRoad, void> {
  const { points, heights, stations, sections, marks } = planCarriageway(pack, c, exitX);
  yield;
  return yield* realRoadSteps({
    points: points.map(p => [p[0], p[1]]), heights, stations, sections, bendAxis: points.map(p => [p[0], p[1]]), origin: { x: 0, z: 0 },
    firstPavedSpan: 0,
    openEnd: pack.townLoopCm ? (c === 'e' ? 'end' : 'start') : undefined,
    heightAt, kilometerMarks: marks, altitude: y => pack.altitudeOffsetM + y, taperMetersPerLane: TAPER_M_PER_LANE,
  });
}

function* railSegments(e: RealRoad, w: RealRoad, sites: Sp070Sites, uturn: Sp070UTurn, reverse?: Sp070UTurn): Generator<void, RailSegment[], void> {
  const segments: RailSegment[] = [];
  for (const road of [e, w]) {
    const last = [-1, -1];
    road.rails.forEach((pair, i) => {
      const a = road.sections[i]!;
      [-1, 1].forEach((side, k) => {
        const rail = pair[k]!;
        const previous = last[k]!;
        last[k] = -1;
        if (rail.lengthSq <= 1e-9 || sites.skipEdge(a, side as -1 | 1)) return;
        const scale = side / Math.sqrt(rail.lengthSq);
        last[k] = segments.length;
        segments.push({ ...rail, previous, nx: -rail.dz * scale, nz: rail.dx * scale });
      });
    });
    yield;
  }
  const end = (road: RealRoad, side: 0 | 1, last: boolean): [number, number] => {
    const rail = road.rails[last ? road.rails.length - 1 : 0]![side]!;
    return last ? [rail.x + rail.dx, rail.z + rail.dz] : [rail.x, rail.z];
  };
  const cap = (a: readonly [number, number], b: readonly [number, number], hx: number, hz: number): void => {
    const dx = b[0] - a[0], dz = b[1] - a[1], lengthSq = dx * dx + dz * dz;
    if (lengthSq < 1e-9) return;
    const length = Math.sqrt(lengthSq), flip = -dz * hx + dx * hz < 0 ? -1 : 1;
    segments.push({ x: a[0], z: a[1], dx, dz, lengthSq, nx: flip * -dz / length, nz: flip * dx / length });
  };
  const eFirst = e.sections[0]!;
  cap(end(e, 1, false), end(w, 1, true), -eFirst.tx, -eFirst.tz);
  for (const line of [sites.outline, uturn.inner, uturn.outer, reverse?.inner ?? []]) {
    line.forEach((a, k) => {
      const b = line[k + 1];
      if (b) cap([a.x, a.z], [b.x, b.z], a.hx, a.hz);
    });
  }
  return segments;
}

const cellKey = (x: number, z: number): number => (Math.floor(x / RAIL_CELL) + 4096) * 8192 + Math.floor(z / RAIL_CELL) + 4096;

const HASH_SLICE = 8000;

function* railHash(segments: readonly RailSegment[]): Generator<void, Map<number, number[]>, void> {
  const cells = new Map<number, number[]>();
  for (let index = 0; index < segments.length; index++) {
    if (index % HASH_SLICE === HASH_SLICE - 1) yield;
    const s = segments[index]!;
    const x1 = s.x + s.dx, z1 = s.z + s.dz;
    const x0 = Math.floor((Math.min(s.x, x1) - RAIL_REACH_M) / RAIL_CELL), x2 = Math.floor((Math.max(s.x, x1) + RAIL_REACH_M) / RAIL_CELL);
    const z0 = Math.floor((Math.min(s.z, z1) - RAIL_REACH_M) / RAIL_CELL), z2 = Math.floor((Math.max(s.z, z1) + RAIL_REACH_M) / RAIL_CELL);
    for (let cx = x0; cx <= x2; cx++) for (let cz = z0; cz <= z2; cz++) {
      const key = (cx + 4096) * 8192 + cz + 4096;
      const list = cells.get(key);
      if (list) list.push(index);
      else cells.set(key, [index]);
    }
  }
  return cells;
}

function* mergeChunks(e: RealRoad, w: RealRoad): Generator<void, ReturnType<typeof roadChunks>, void> {
  const keyOf = (x: number, z: number): string => Math.floor(x / HALF_TILE_W) + ',' + Math.floor(z / HALF_TILE_D);
  const east = roadChunks(e, keyOf);
  yield;
  const west = roadChunks(w, keyOf);
  yield;
  const spans = new Map(east.spans);
  for (const [key, list] of west.spans) spans.set(key, [...(spans.get(key) ?? []), ...list.map(i => i + e.sections.length)]);
  return { spans, roads: [e, w], keyOf };
}

export function* assembleSp070(pack: Sp070Pack, e: RealRoad, w: RealRoad, exitX: number): Generator<void, Sp070Road, void> {
  const sites = sp070Sites(pack, e, w);
  const uturn = sp070UTurn(e, w, pack.townLoopCm ? -25865 : undefined);
  const reverseTurn = pack.townLoopCm ? sp070UTurn(w, e, -25975) : undefined;
  function nearer(x: number, z: number, contact = false, previousY?: number) {
    const east = contact ? e.surfaceSample(x,z) : e.sample(x,z);
    const a = sites.widen(east,x,z,contact), b = contact ? w.surfaceSample(x,z) : w.sample(x,z);
    const c = (reverseTurn && z < -25920 ? reverseTurn : uturn).sample(x,z);
    const stacked = previousY !== undefined && a.offset <= a.radius && b.offset <= b.radius && Math.abs(a.height-b.height) > 1;
    const west = stacked ? Math.abs(b.height-previousY) < Math.abs(a.height-previousY) : b.offset-b.radius < a.offset-a.radius;
    const near = west ? b : a;
    if (c.offset-c.radius < near.offset-near.radius) return { road: e, near: c, bulb: true };
    return { road: west ? w : e, near, bulb: false };
  }
  const surfaceSample = (x: number, z: number) => nearer(x,z,true).near;
  const siteGround = { groundY: (x: number, z: number) => surfaceSample(x,z).height };
  const leftOf = (road: RealRoad, near: ReturnType<RealRoad['sample']>, x: number, z: number): boolean => {
    const s = sectionAt(road.sections, near.along);
    return (x - s.p.x) * s.tz - (z - s.p.z) * s.tx > 0;
  };
  const medianCap = (x: number, z: number, y: number): number => {
    const a = e.sample(x, z), b = w.sample(x, z);
    const ca = Math.max(0, a.offset - a.radius), cb = Math.max(0, b.offset - b.radius);
    if (!(ca + cb <= MEDIAN_MAX_M) || !leftOf(e, a, x, z) || !leftOf(w, b, x, z)) return y;
    return Math.min(y, MathUtils.lerp(a.height, b.height, ca / (ca + cb || 1)) - ROAD_BED_M);
  };
  const pair: RealRoad = {
    ...e,
    points: [...e.points, ...w.points], heights: [...e.heights, ...w.heights], layout: [...e.layout, ...w.layout],
    sections: [...e.sections, ...w.sections], rails: [...e.rails, ...w.rails],
    sample: (x, z) => nearer(x, z).near, surfaceSample,
    terrainHeight: (x, z, near = nearer(x, z).near) => medianCap(x, z, e.terrainHeight(x, z, near)),
  };
  const segments = yield* railSegments(e, w, sites, uturn, reverseTurn);
  yield;
  const cells = yield* railHash(segments);
  yield;
  const chunks = yield* mergeChunks(e, w);
  const covers = (x: number, z: number): boolean => pack.hasTile(Math.round(x / TILE_WIDTH_M), Math.round(z / TILE_DEPTH_M));
  const frame = (road: RealRoad, c: Sp070Carriageway): Sp070Frame => {
    const { stations, sections } = planCarriageway(pack, c, exitX);
    return { road, stations, sections };
  };
  return {
    pair, frames: { e: frame(e, 'e'), w: frame(w, 'w') }, chunks, uturn, reverseTurn, townLoopCm: pack.townLoopCm, sites,
    sample: pair.sample,
    onRoad: (x, z) => {
      const { offset, radius } = nearer(x, z).near;
      return offset <= radius;
    },
    covers,
    groundY: (x, z) => {
      if (!covers(x, z)) return null;
      const { near, bulb } = nearer(x,z,true);
      if (near.offset <= near.radius + 0.7) return near.height;
      return medianCap(x, z, bulb ? e.terrainHeight(x, z, near) : e.terrainHeight(x, z));
    },
    support: v => {
      if (sites.onPad(v.pos.x, v.pos.y) || uturn.onBulb(v.pos.x, v.pos.y) || reverseTurn?.onBulb(v.pos.x, v.pos.y)) supportAxles(siteGround,v,2*v.halfLen);
      else nearer(v.pos.x, v.pos.y, false, v.roadY).road.support(v, true);
      v.roadCurv = 0;
    },
    collide: (pos, radius, out, twoSided = false) => {
      if (reverseTurn && Math.abs(pos.x - exitX) < WORKS_HALF_WIDTH + radius && pos.y > WORKS_Z - .4 - radius && pos.y < WORKS_Z + 5) {
        pos.y = WORKS_Z - .4 - radius;
        out.set(0, -1);
        return true;
      }
      const blocked = sites.pushOut(pos, radius, out);
      const list = cells.get(cellKey(pos.x, pos.y));
      if (!list) return blocked;
      let nearest = Infinity, nx = 0, nz = 0, depth = 0;
      for (const index of list) {
        const s = segments[index]!;
        const rx = pos.x - s.x, rz = pos.y - s.z;
        const t = (rx * s.dx + rz * s.dz) / s.lengthSq;
        if (t > 1) continue;
        if (t < 0) {
          // A convex joint can fall outside both face projections.
          if (s.previous === undefined || s.previous < 0) continue;
          const prev = segments[s.previous]!;
          if (rx * prev.dx + rz * prev.dz <= 0) continue;
          const d2 = rx * rx + rz * rz;
          if (d2 >= radius * radius || d2 === 0) continue;
          if (!twoSided && rx * s.nx + rz * s.nz <= 0) continue;
          const d = Math.sqrt(d2);
          if (d >= nearest) continue;
          nearest = d;
          depth = radius - d;
          nx = rx / d;
          nz = rz / d;
          continue;
        }
        const signed = rx * s.nx + rz * s.nz;
        if (twoSided ? Math.abs(signed) >= radius : signed <= -RAIL_BEHIND_M || signed >= radius) continue;
        const distance = !twoSided && signed < 0 ? radius - signed : Math.abs(signed);
        if (distance >= nearest) continue;
        nearest = distance;
        const side = twoSided && signed < 0 ? -1 : 1;
        depth = radius - side * signed;
        nx = side * s.nx;
        nz = side * s.nz;
      }
      if (!depth) return blocked;
      pos.x += nx * depth;
      pos.y += nz * depth;
      out.set(nx, nz);
      return true;
    },
  };
}
