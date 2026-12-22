import type { TerrainPhysics } from '../../terrain-physics';
import type { WheelFinish } from '../../../models/vehicle-physics';
import { supportAxles } from '../real-road/axle-support';
import { SAO_PAULO_PORTAL, SAO_PAULO_PORTAL_LANES, type PortalEnd } from '../sao-paulo/sao-paulo-portal';
import { MathUtils, type Vector2 } from 'three';
import { streetTileContract } from '../../../models/organic-street-region';
import { TILE_DEPTH_M, TILE_WIDTH_M } from '../../../models/world-descriptor';
import type { Vehicle } from '../../../models/vehicle';
import { realRoadSteps, ROAD_BED_M, roadChunks, type RealRoad, type RoadPoint } from '../real-road/real-road';
import type { Sp070Carriageway, Sp070Pack, Sp070Section } from './sp070-pack';
import { sectionAt, sp070Sites, type Sp070Sites } from './sp070-sites';
import { sp070UTurn, type Sp070UTurn } from './sp070-uturn';

export const SP070_LABEL = 'SP-070';
export const HALF_TILE_W = TILE_WIDTH_M / 2;
export const HALF_TILE_D = TILE_DEPTH_M / 2;

const TAPER_M_PER_LANE = 60;
const LEAD_STEP_M = 10;
const LEAD_PULL_PORTAL = 1, LEAD_PULL_AXIS = .8;
const PORTAL_RUN_M = 270;
const PORTAL_MAXSPEED = 60, PORTAL_STRAIGHT_M = 30, PORTAL_TAPER_M_PER_LANE = 90;
const RAIL_CELL = 32;
const RAIL_SLICE = 256;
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
  /** World tiles the highway owns: its pack plus the lead into São Paulo. */
  hasTile(i: number, j: number): boolean;
  sample(x: number, z: number): ReturnType<RealRoad['sample']>;
  onRoad(x: number, z: number): boolean;
  covers(x: number, z: number): boolean;
  groundY(x: number, z: number): number | null;
  wheelSurface(x: number, z: number, terrain: TerrainPhysics, previousY?: number): { y: number; finish: WheelFinish };
  support(v: Vehicle): void;
  collide(pos: Plan, radius: number, out: Vector2, twoSided?: boolean): boolean;
}

export function sp070ExitX(seed: string): number {
  return streetTileContract(seed, 0, -4).north / 100;
}

/** Lead from the São Paulo portal to the surveyed axis: a straight along the portal heading, then a Hermite curve; the axis end excluded. */
function leadIn(portal: PortalEnd, anchor: RoadPoint, heading: RoadPoint, anchorY: number): { points: RoadPoint[]; heights: number[] } {
  const x = portal.x + portal.tx * PORTAL_STRAIGHT_M, z = portal.z + portal.tz * PORTAL_STRAIGHT_M;
  const chord = Math.hypot(anchor[0] - x, anchor[1] - z);
  const out = chord * LEAD_PULL_PORTAL, back = chord * LEAD_PULL_AXIS;
  const count = Math.max(1, Math.ceil(chord / LEAD_STEP_M));
  const points: RoadPoint[] = [[portal.x, portal.z]], heights: number[] = [portal.y];
  for (let k = 0; k < count; k++) {
    const t = k / count, t2 = t * t, t3 = t2 * t;
    const a = 2 * t3 - 3 * t2 + 1, b = t3 - 2 * t2 + t, c = -2 * t3 + 3 * t2, d = t3 - t2;
    points.push([
      a * x + b * portal.tx * out + c * anchor[0] + d * heading[0] * back,
      a * z + b * portal.tz * out + c * anchor[1] + d * heading[1] * back,
    ]);
    heights.push(MathUtils.lerp(portal.y, anchorY, MathUtils.smoothstep(t, 0, 1)));
  }
  return { points, heights };
}

function unit(from: RoadPoint, to: RoadPoint): RoadPoint {
  const dx = to[0] - from[0], dz = to[1] - from[1], length = Math.hypot(dx, dz);
  return [dx / length, dz / length];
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
  /** Portal straight end and lead/axis seam, so the bend fit of the surveyed axis ignores the lead. */
  readonly bendNodes: number[];
}

function planCarriageway(pack: Sp070Pack, c: Sp070Carriageway): CarriagewayPlan {
  const axis = pack.axes[c], east = c === 'e', last = axis.count - 1;
  const axisPoints: RoadPoint[] = [], axisHeights: number[] = [], axisStations: number[] = [];
  for (let i = 0; i < axis.count; i++) {
    axisPoints.push([axis.points[i * 3]!, axis.points[i * 3 + 2]!]);
    axisHeights.push(axis.points[i * 3 + 1]!);
    axisStations.push(axis.stations?.[i] ?? (i === last ? axis.lengthM : i * axis.stepM));
  }
  const portal = east ? SAO_PAULO_PORTAL.out : { ...SAO_PAULO_PORTAL.in, tx: -SAO_PAULO_PORTAL.in.tx, tz: -SAO_PAULO_PORTAL.in.tz };
  const anchor = east ? 0 : last;
  const lead = leadIn(portal, axisPoints[anchor]!, unit(axisPoints[anchor]!, axisPoints[east ? 1 : last - 1]!), axisHeights[anchor]!);
  const n = lead.points.length;
  const portalSection = (fromIndex: number): Sp070Section =>
    ({ fromIndex, lanes: SAO_PAULO_PORTAL_LANES, travelLanes: SAO_PAULO_PORTAL_LANES, structure: 'road', maxspeed: PORTAL_MAXSPEED, taperMetersPerLane: PORTAL_TAPER_M_PER_LANE });
  let points: RoadPoint[], heights: number[], stations: number[], sections: Sp070Section[], bendNodes: number[], shift = 0;
  if (east) {
    const stationsLead = cumulative(lead.points, lead.points[0]!, 0);
    shift = cumulative([axisPoints[0]!], lead.points[n - 1]!, stationsLead[n - 1]!)[0]!;
    points = [...lead.points, ...axisPoints];
    stations = [...stationsLead, ...axisStations.map(s => s + shift)];
    heights = [...lead.heights, ...axisHeights];
    const taper = stationsLead.findIndex(s => s >= PORTAL_RUN_M);
    sections = [portalSection(0), ...axis.sections.map((s, i) => ({ ...s, fromIndex: i ? s.fromIndex + n : taper }))];
    bendNodes = [1, n];
  } else {
    const back = [...lead.points].reverse();
    points = [...axisPoints, ...back];
    stations = [...axisStations, ...cumulative(back, axisPoints[last]!, axis.lengthM)];
    heights = [...axisHeights, ...[...lead.heights].reverse()];
    const end = stations[stations.length - 1]!;
    sections = [...axis.sections, portalSection(stations.findIndex((s, i) => i >= axis.count && end - s <= PORTAL_RUN_M))];
    bendNodes = [last, points.length - 2];
  }
  const marks = axis.kmMarks.map(([m, km]): readonly number[] => [m + shift, km]).sort((p, q) => p[0]! - q[0]!);
  return { points, heights, stations, sections, marks, bendNodes };
}

/** Builds one carriageway with its lead from the São Paulo portal; the eastbound one must receive the westbound terrain as `heightAt`. */
export function* buildCarriageway(pack: Sp070Pack, c: Sp070Carriageway, exitX: number, heightAt: (x: number, z: number) => number): Generator<void, RealRoad, void> {
  const { points, heights, stations, sections, marks, bendNodes } = planCarriageway(pack, c);
  yield;
  return yield* realRoadSteps({
    points: points.map(p => [p[0], p[1]]), heights, stations, sections, bendAxis: points.map(p => [p[0], p[1]]), origin: { x: 0, z: 0 },
    firstPavedSpan: 0,
    openEnd: pack.townLoopCm ? 'both' : c === 'e' ? 'start' : 'end',
    bendNodes,
    heightAt, kilometerMarks: marks, altitude: y => pack.altitudeOffsetM + y, taperMetersPerLane: TAPER_M_PER_LANE,
  });
}

function* railSegments(e: RealRoad, w: RealRoad, sites: Sp070Sites, uturn: Sp070UTurn, reverse?: Sp070UTurn): Generator<void, RailSegment[], void> {
  const segments: RailSegment[] = [];
  for (const road of [e, w]) {
    const last = [-1, -1];
    for (let i = 0; i < road.rails.length; i++) {
      if (i && i % RAIL_SLICE === 0) yield;
      const pair = road.rails[i]!;
      const a = road.sections[i]!;
      for (let k = 0; k < 2; k++) {
        const side = k === 0 ? -1 : 1;
        const { x, z, dx, dz, lengthSq } = pair[k]!;
        const previous = last[k]!;
        last[k] = -1;
        if (lengthSq <= 1e-9 || sites.skipEdge(a, side)) continue;
        const scale = side / Math.sqrt(lengthSq);
        last[k] = segments.length;
        segments.push({ x, z, dx, dz, lengthSq, previous, nx: -dz * scale, nz: dx * scale });
      }
    }
    yield;
  }
  const cap = (a: readonly [number, number], b: readonly [number, number], hx: number, hz: number): void => {
    const dx = b[0] - a[0], dz = b[1] - a[1], lengthSq = dx * dx + dz * dz;
    if (lengthSq < 1e-9) return;
    const length = Math.sqrt(lengthSq), flip = -dz * hx + dx * hz < 0 ? -1 : 1;
    segments.push({ x: a[0], z: a[1], dx, dz, lengthSq, nx: flip * -dz / length, nz: flip * dx / length });
  };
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
  // The São Paulo portal sits 10 cm inside the city's tile; its first span still belongs to the lead.
  const keyOf = (x: number, z: number): string => Math.floor(Math.max(x, -HALF_TILE_W) / HALF_TILE_W) + ',' + Math.floor(z / HALF_TILE_D);
  const east = roadChunks(e, keyOf);
  yield;
  const west = roadChunks(w, keyOf);
  yield;
  const spans = new Map(east.spans);
  for (const [key, list] of west.spans) spans.set(key, [...(spans.get(key) ?? []), ...list.map(i => i + e.sections.length)]);
  return { spans, roads: [e, w], keyOf };
}

/** Tiles under the lead sections, east of the São Paulo pack, which owns every tile west of x = -240. */
function leadTiles(e: RealRoad, w: RealRoad): Set<number> {
  const tiles = new Set<number>();
  for (const road of [e, w]) {
    for (const { p } of road.sections) {
      const i = Math.round(p.x / TILE_WIDTH_M), j = Math.round(p.z / TILE_DEPTH_M);
      if (i >= 0 && j > -6) tiles.add(i * 4096 + j);
    }
  }
  return tiles;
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
  const lead = leadTiles(e, w);
  const hasTile = (i: number, j: number): boolean => pack.hasTile(i, j) || lead.has(i * 4096 + j);
  // The angled pavement crosses the tile boundary before its centreline does.
  function onLead(x: number, z: number, end: RealRoad['sections'][number], direction: 1 | -1): boolean {
    const dx = x - end.p.x, dz = z - end.p.z;
    const along = direction * (dx * end.tx + dz * end.tz);
    return along >= -1e-4 && along <= PORTAL_STRAIGHT_M && Math.abs(dx * end.tz - dz * end.tx) <= end.radius;
  }
  const covers = (x: number, z: number): boolean => hasTile(Math.round(x / TILE_WIDTH_M), Math.round(z / TILE_DEPTH_M)) ||
    (x < -HALF_TILE_W && (onLead(x, z, e.sections[0]!, 1) || onLead(x, z, w.sections[w.sections.length - 1]!, -1)));
  const frame = (road: RealRoad, c: Sp070Carriageway): Sp070Frame => {
    const { stations, sections } = planCarriageway(pack, c);
    return { road, stations, sections };
  };
  return {
    pair, frames: { e: frame(e, 'e'), w: frame(w, 'w') }, chunks, uturn, reverseTurn, townLoopCm: pack.townLoopCm, sites,
    hasTile, sample: pair.sample,
    onRoad: (x, z) => {
      const { offset, radius } = nearer(x, z).near;
      return offset <= radius;
    },
    covers,
    wheelSurface(x,z,terrain,previousY) {
      if (!covers(x,z)) return { y: 0, finish: 'grass' };
      const { near, road } = nearer(x,z,true,previousY);
      const y = near.offset <= near.radius ? near.height : this.groundY(x,z) ?? 0;
      return { y, finish: terrain.roadside(road,near,x,z) };
    },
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
