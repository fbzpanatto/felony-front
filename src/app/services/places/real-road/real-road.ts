import { CatmullRomCurve3, MathUtils, Vector3 } from 'three';
import { arcLengthCm, pointAt, STREET_CLASS_PROFILES, travelAt, type Piece } from '../../../models/organic-street-network';
import { ROAD_PROFILES } from '../../../models/road-profile';
import { GUTTER, type GutterHit } from '../../../models/gutter';
import type { Vehicle } from '../../../models/vehicle';
import { railCellKey } from './road-rails';
import { supportAxles } from './axle-support';
import { stripHeight } from './road-strip';
import { bendGeometry, clearInnerRail } from './bend-clearance';
import { laneTapers } from './road-taper';

export const RAIL_OFFSET: number = GUTTER.width;
export const LANE_WIDTH = ROAD_PROFILES[STREET_CLASS_PROFILES.P1].laneWidth;
export const EDGE_INSET = 0.3;
export const ROAD_BED_M = 0.32;
const SAMPLE_CELL = 32;

export type RoadPoint = readonly [x: number, z: number];

export interface RoadSectionInput {
  fromIndex: number;
  lanes: number;
  travelLanes: number;
  structure: string;
  /** Longer lane taper into or out of this section, in metres per lane. */
  taperMetersPerLane?: number;
}

export interface RoadSample {
  cut: number;
  along: number;
  grade: number;
  gate: number;
  height: number;
  offset: number;
  radius: number;
  structure: string;
  /** Which side of the axis the point lies on, -1 or 1. */
  side?: number;
}

export interface RealRoadInput {
  points: RoadPoint[];
  heights: readonly number[];
  stations: readonly number[];
  sections: readonly RoadSectionInput[];
  bendAxis: readonly (readonly number[])[];
  origin: { x: number; z: number };
  heightAt: (x: number, z: number) => number;
  kilometerMarks: readonly (readonly number[])[];
  altitude: (y: number) => number;
  laneWidth?: number;
  vergeWidth?: number;
  gutters?: boolean;
  firstPavedSpan?: number;
  taperMetersPerLane?: number;
  openEnd?: 'start' | 'end' | 'both';
  /** Axis indices the bend fit must pass through, such as the end of a straight run into a portal. */
  bendNodes?: readonly number[];
  bendRadius?: number;
}

export function bankSoilWeight(x: number, z: number, clearance: number, fill: number, interpolate = false): number {
  const verge = 3 + 1.3 * Math.sin(x / 9 - z / 7);
  const width = verge + Math.min(11, Math.max(0, fill));
  // Keep signed distances through interpolation when the verge is narrower than a grid cell.
  if (interpolate) return 1 - clearance / Math.max(3.5, width);
  const t = Math.max(0, Math.min(1, clearance / width));
  return 1 - t * t * (3 - 2 * t);
}

export function roadBends(axis: readonly (readonly number[])[], origin: { x: number; z: number }, keep: readonly number[] = [], bendRadius = 0) {
  const surveyed = axis.map(([east, north]) => ({ x: east * 100, z: north * 100 }));
  let station = 0;
  const measured = surveyed.map((p, i) => {
    if (i) station += Math.hypot(p.x - surveyed[i - 1].x, p.z - surveyed[i - 1].z);
    return { ...p, station };
  });
  const nodes = [measured[0]];
  // Keep each run within 1.5 metres of the survey before fitting tangent arcs.
  function simplify(first: number, last: number) {
    const a = measured[first], b = measured[last], dx = b.x - a.x, dz = b.z - a.z;
    const squared = dx * dx + dz * dz;
    let worst = 150, split = first;
    for (let i = first + 1; i < last; i++) {
      const p = measured[i], t = squared ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / squared)) : 0;
      const error = Math.hypot(p.x - a.x - t * dx, p.z - a.z - t * dz);
      if (error > worst) { worst = error; split = i; }
    }
    if (split === first) nodes.push(b);
    else { simplify(first, split); simplify(split, last); }
  }
  let from = 0;
  for (const node of [...keep].sort((a, b) => a - b)) {
    if (node <= from || node >= measured.length - 1) continue;
    simplify(from, node);
    from = node;
  }
  simplify(from, measured.length - 1);
  if (bendRadius) clearInnerRail(nodes, bendRadius);
  const pieces: { curve: Piece; start: number; end: number }[] = [];
  let previous: Piece['a'] = nodes[0];
  function append(b: Piece['b'], end: number, s = 0) {
    const start = pieces.at(-1)?.end ?? 0;
    if (end - start > 0.00001) pieces.push({ curve: { a: previous, b, s }, start, end });
    previous = b;
  }
  for (let i = 1; i < nodes.length - 1; i++) {
    const a = nodes[i - 1], b = nodes[i], c = nodes[i + 1];
    const { incoming, outgoing, ux, uz, vx, vz, turn, trim } = bendGeometry(a, b, c);
    if (Math.abs(turn) < 0.00001) continue;
    const enter = { x: b.x - ux * trim, z: b.z - uz * trim };
    const exit = { x: b.x + vx * trim, z: b.z + vz * trim };
    const sagitta = -Math.hypot(exit.x - enter.x, exit.z - enter.z) / 2 * Math.tan(turn / 4);
    append(enter, b.station - trim / incoming * (b.station - a.station));
    append(exit, b.station + trim / outgoing * (c.station - b.station), sagitta);
  }
  const last = nodes[nodes.length - 1];
  append(last, last.station);
  let index = 0;
  // The route builder visits stations in increasing survey distance.
  function at(meters: number) {
    const cm = meters * 100;
    while (index + 1 < pieces.length && cm > pieces[index].end) index++;
    const { curve, start, end } = pieces[index];
    const t = Math.max(0, Math.min(1, (cm - start) / (end - start)));
    const p = pointAt(curve, t), tangent = travelAt(curve, t);
    return { x: origin.x + p.x / 100, z: origin.z + p.z / 100, tangent };
  }
  return { at, length: pieces.reduce((total, { curve }) => total + arcLengthCm(curve), 0) / 100 };
}

const SLICE = 100;

function* build(input: RealRoadInput) {
  const { points, heights, heightAt, altitude, kilometerMarks } = input;
  let run = 0;
  const tapers = input.taperMetersPerLane ? laneTapers(input.sections, input.stations, input.taperMetersPerLane) : null;
  const laneWidth = input.laneWidth ?? LANE_WIDTH;
  const vergeWidth = input.vergeWidth ?? RAIL_OFFSET;
  const layout = points.map((_, i) => {
    const runs = input.sections;
    if (run + 1 < runs.length && i >= runs[run + 1].fromIndex) run++;
    const { lanes, travelLanes, structure } = runs[run];
    if (!tapers) {
      const radius = lanes * laneWidth / 2 + EDGE_INSET;
      return { radius, divider: (travelLanes - lanes / 2) * laneWidth, lanes, travelLanes, structure };
    }
    const { width, marked } = tapers[i], travelRatio = travelLanes / lanes;
    const radius = width * laneWidth / 2 + EDGE_INSET;
    return { radius, divider: (travelRatio * width - width / 2) * laneWidth, lanes: marked, travelLanes: travelRatio * marked, structure };
  });
  yield;
  const open = (end: 'start' | 'end') => input.openEnd === end || input.openEnd === 'both';
  const portals = new Map<number, { x: number; z: number }>();
  for (const portal of [open('start') ? 0 : -1, open('end') ? points.length - 1 : -1]) {
    const from = points[Math.max(0,portal-1)], to = points[Math.max(1,portal)];
    const dx = to[0]-from[0], dz = to[1]-from[1], length = Math.hypot(dx,dz);
    if (portal >= 0 && length > 0) portals.set(portal, { x: dx/length, z: dz/length });
  }
  const curve = new CatmullRomCurve3(points.map(([x, z], i) => new Vector3(x, heights[i], z)));
  const spine: Vector3[] = [];
  const stations: number[] = [];
  function metersAt(position: number) {
    const i = Math.min(Math.floor(position), points.length - 2);
    return MathUtils.lerp(input.stations[i], input.stations[i + 1], position - i);
  }
  const bends = roadBends(input.bendAxis, input.origin, input.bendNodes, input.bendRadius);
  const tangents: { x: number; z: number }[] = [];
  function addSection(station: number) {
    const { x, z, tangent } = bends.at(metersAt(station));
    const p = curve.getPoint(station / (points.length - 1));
    p.x = x;
    p.z = z;
    if (Number.isInteger(station)) points[station] = [x, z];
    spine.push(p);
    stations.push(station);
    // Preserve the surveyed portal heading across independent bend simplifications.
    tangents.push(portals.get(station) ?? tangent);
  }
  for (let i = 0; i < points.length - 1; i++) {
    const count = Math.ceil((metersAt(i + 1) - metersAt(i)) / 1.25);
    for (let j = 0; j < count; j++) addSection(i + j / count);
    if (i % SLICE === SLICE - 1) yield;
  }
  addSection(points.length - 1);
  const first = spine[0], last = spine[spine.length - 1];
  if (!open('start')) {
    spine.unshift(first.clone().addScaledVector(first.clone().sub(spine[1]).normalize(), 7));
    stations.unshift(0);
    tangents.unshift(tangents[0]);
  }
  if (!open('end')) {
    spine.push(last.clone().addScaledVector(last.clone().sub(spine[spine.length - 2]).normalize(), 7));
    stations.push(points.length - 1);
    tangents.push(tangents[tangents.length - 1]);
  }
  const measureSection = (p: Vector3, i: number) => {
    const station = stations[i], start = Math.floor(station);
    const tangent = tangents[i];
    const a = layout[start], b = layout[Math.min(start + 1, layout.length - 1)];
    const t = station - start;
    const radius = MathUtils.lerp(a.radius, b.radius, t);
    const relief = (side: number, reach: number) => heightAt(p.x + tangent.z * side * reach, p.z - tangent.x * side * reach) - p.y;
    const crossfall = (side: number) => a.structure === 'road'
      ? MathUtils.smoothstep(relief(side, 34), 3, 13) * MathUtils.smoothstep(-relief(-side, 48), 3, 14) : 0;
    const leftCut = crossfall(-1), rightCut = crossfall(1);
    return { ...(input.gutters && a.structure === 'road' ? { gutters: 3 } : {}), p, leftCut, rightCut, tx: tangent.x, tz: tangent.z, layout: a, radius,
      divider: a.divider + (b.divider - a.divider) * t, meters: metersAt(station) };
  };
  const sections: ReturnType<typeof measureSection>[] = [];
  for (let i = 0; i < spine.length; i++) {
    sections.push(measureSection(spine[i], i));
    if (i % SLICE === SLICE - 1) yield;
  }
  const spans = sections.slice(1).map(({ p }, i) => {
    const a = spine[i], dx = p.x - a.x, dz = p.z - a.z;
    return { dx, dz, invLengthSq: 1 / (dx * dx + dz * dz) };
  });
  yield;
  const cells = new Map<number, number[]>();
  spans.forEach((_, i) => {
    const a = spine[i], b = spine[i + 1];
    for (let x = Math.floor(Math.min(a.x, b.x) / SAMPLE_CELL) - 1; x <= Math.floor(Math.max(a.x, b.x) / SAMPLE_CELL) + 1; x++) {
      for (let z = Math.floor(Math.min(a.z, b.z) / SAMPLE_CELL) - 1; z <= Math.floor(Math.max(a.z, b.z) / SAMPLE_CELL) + 1; z++) {
        const key = railCellKey(x, z);
        const list = cells.get(key);
        if (list) list.push(i);
        else cells.set(key, [i]);
      }
    }
  });
  yield;
  const rails = sections.slice(0, -1).map((a, i) => {
    const b = sections[i + 1];
    return [-1, 1].map(side => {
      const x = a.p.x + side * a.tz * (a.radius + vergeWidth), z = a.p.z - side * a.tx * (a.radius + vergeWidth);
      const dx = b.p.x + side * b.tz * (b.radius + vergeWidth) - x, dz = b.p.z - side * b.tx * (b.radius + vergeWidth) - z;
      return { x, z, dx, dz, lengthSq: dx * dx + dz * dz };
    });
  });
  let memoX = NaN, memoZ = NaN, memo: ReturnType<typeof measure>;
  function sample(x: number, z: number) {
    if (x === memoX && z === memoZ) return memo;
    memoX = x;
    memoZ = z;
    memo = measure(x, z);
    return memo;
  }
  function surfaceSample(x: number, z: number, dx = 0, dz = 0) {
    return measure(x,z,undefined,input.firstPavedSpan,dx,dz);
  }
  function measure(x: number, z: number, hit?: GutterHit, firstPavedSpan?: number, dx = 0, dz = 0): RoadSample {
    let nearest = Infinity, index = 0;
    const candidates = cells.get(railCellKey(Math.floor(x / SAMPLE_CELL), Math.floor(z / SAMPLE_CELL)));
    if (!candidates) return { cut: 0, along: 0, grade: 0, gate: 0, height: 0, offset: Infinity, radius: 0, structure: 'road' };
    for (const i of candidates) {
      const dx = x - spine[i].x, dz = z - spine[i].z, span = spans[i];
      const t = Math.max(0, Math.min(1, (dx * span.dx + dz * span.dz) * span.invLengthSq));
      const dist = (dx - t * span.dx) ** 2 + (dz - t * span.dz) ** 2;
      if (dist >= nearest) continue;
      nearest = dist;
      index = i;
    }
    const station = (i: number) => (x - spine[i].x) * sections[i].tx + (z - spine[i].z) * sections[i].tz;
    // Use the pavement cross sections so both lanes meet at exactly the same elevation at a seam.
    while (index > 0 && station(index) < 0) index--;
    while (index + 1 < spans.length && station(index + 1) > 0) index++;
    const start = station(index), end = station(index + 1);
    const t = start <= 0 ? 0 : end >= 0 ? 1 : start / (start - end);
    const position = MathUtils.lerp(stations[index], stations[index + 1], t);
    const along = metersAt(position);
    const grade = (spine[index + 1].y - spine[index].y) * Math.sqrt(spans[index].invLengthSq);
    const a = sections[index], b = sections[index + 1];
    const side = (x - a.p.x) * a.tz - (z - a.p.z) * a.tx;
    if (hit && a.gutters) {
      const sign = Math.sign(side);
      const nx = sign * MathUtils.lerp(a.tz,b.tz,t), nz = -sign * MathUtils.lerp(a.tx,b.tx,t);
      const scale = Math.sqrt(nx*nx + nz*nz);
      const lateral = (x-MathUtils.lerp(a.p.x,b.p.x,t))*nx + (z-MathUtils.lerp(a.p.z,b.p.z,t))*nz;
      if (scale > 0) {
        hit.nx = nx / scale;
        hit.nz = nz / scale;
        hit.offset = lateral / (scale * scale) - MathUtils.lerp(a.radius,b.radius,t);
      }
    }
    const cut = Math.sign(side) * MathUtils.lerp(a.rightCut - a.leftCut, b.rightCut - b.leftCut, t);
    const radius = a.radius + t * (b.radius - a.radius), offset = Math.sqrt(nearest);
    const surface = firstPavedSpan !== undefined && offset <= radius + RAIL_OFFSET
      ? stripHeight(sections, index, firstPavedSpan, x, z, dx, dz) : null;
    return { cut, along, grade, gate: Math.floor(position), height: surface ?? a.p.y + t * (b.p.y - a.p.y),
      offset, side: Math.sign(side), radius, structure: a.layout.structure };
  }
  function terrainHeight(x: number, z: number, road = sample(x, z)) {
    const natural = heightAt(x, z);
    if (!Number.isFinite(road.offset)) return natural;
    const bed = road.structure === 'road' ? road.height - ROAD_BED_M
      : road.structure === 'bridge' ? Math.min(natural, road.height - 1.8) : road.height - 1.8;
    const clearance = road.offset - road.radius;
    const sightline = road.height + Math.max(0, clearance - 3) * 0.65;
    const fill = Math.max(0, bed - natural);
    const run = 8 + Math.min(17, fill * 1.6) + 1.6 * Math.sin(x / 12 + z / 17);
    const blend = road.structure === 'road' ? MathUtils.smoothstep(clearance, vergeWidth, run) : MathUtils.smoothstep(clearance, 5, 20);
    const base = MathUtils.lerp(bed, Math.min(natural, sightline), blend);
    if (!road.cut || clearance <= 5 || clearance >= 34) return base;
    const crest = 7.5 + 1.2 * Math.sin(x / 8 + z / 11);
    const rock = bed + crest * MathUtils.smoothstep(clearance, 6, 12);
    const profile = road.cut > 0 ? Math.max(base, rock) : Math.min(base, MathUtils.lerp(bed, natural, MathUtils.smoothstep(clearance, 5, 13)));
    return MathUtils.lerp(base, profile, Math.abs(road.cut) * (1 - MathUtils.smoothstep(clearance, 16, 34)));
  }
  function practiceHeight(x: number, z: number) {
    const road = surfaceSample(x, z);
    if (road.offset <= road.radius + 0.7) return road.height;
    return MathUtils.lerp(road.height, terrainHeight(x, z, road),
      MathUtils.smoothstep(road.offset, road.radius + 0.7, road.radius + 3));
  }
  const practiceGround = { groundY: practiceHeight };
  const raceGround = { groundY: (x: number, z: number, dx: number, dz: number) => surfaceSample(x,z,dx,dz).height };
  function support(car: Vehicle, practice = false) {
    car.gutterProbe = input.gutters ? measure : undefined;
    supportAxles(practice ? practiceGround : raceGround, car, 2 * car.halfLen, practice ? 0 : .08);
  }
  function telemetry(x: number, z: number, car?: Vehicle) {
    const road = surfaceSample(x, z);
    if (road.offset > road.radius + Math.max(1, vergeWidth)) {
      return car ? { km: null, altitude: altitude(car.roadY), grade: car.roadGrade * 100 } : null;
    }
    const marks = kilometerMarks;
    let i = 1;
    while (i < marks.length - 1 && road.along > marks[i][0]) i++;
    const [a, kmA] = marks[i - 1], [b, kmB] = marks[i];
    return {
      km: MathUtils.lerp(kmA, kmB, (road.along - a) / (b - a)),
      altitude: altitude(road.height),
      grade: road.grade * 100,
    };
  }
  return { points, heights, layout, sections, rails, vergeWidth, sample, surfaceSample, gutterProbe: measure, support, terrainHeight, telemetry, heightAt, kilometerMarks };
}

type Built = ReturnType<typeof build> extends Generator<unknown, infer R, unknown> ? R : never;

export const realRoadSteps = build;

export function realRoad(input: RealRoadInput): Built {
  const steps = build(input);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

export type RealRoad = Built;
export type RoadSection = RealRoad['sections'][number] & { trackWeight?: number; pavementBands?: number };

export function roadChunks(road: RealRoad, keyOf: (x: number, z: number) => string) {
  const spans = new Map<string, number[]>();
  road.sections.slice(0, -1).forEach(({ p }, i) => {
    const key = keyOf(p.x, p.z);
    const list = spans.get(key);
    if (list) list.push(i);
    else spans.set(key, [i]);
  });
  return { spans, roads: [road], keyOf };
}
