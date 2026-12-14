import { cross, DISTRICT_ELBOW_RADIUS, dot, framePoint, type DistrictBounds, type DistrictPoint } from './organic-district-geometry';
import { DISTRICT_VEHICLE_ENVELOPES, type DistrictMovement } from './organic-district-roads';

export type ConvexDistrictPatch = readonly DistrictPoint[];
export interface DistrictJunctionArm {
  readonly outward: DistrictPoint;
  readonly halfWidth: number;
  readonly sidewalkWidth: number;
}

const EPS = 1e-8;
const ARC_STEPS = 12;
const BODY_LENGTH = Math.max(...DISTRICT_VEHICLE_ENVELOPES.map(body => body.halfLength));
const BODY_WIDTH = Math.max(...DISTRICT_VEHICLE_ENVELOPES.map(body => body.halfWidth));

const turn = (a: DistrictPoint, b: DistrictPoint, c: DistrictPoint): number =>
  (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
const delta = (a: DistrictPoint, b: DistrictPoint): DistrictPoint => ({ x: a.x - b.x, z: a.z - b.z });

export function districtPolygonArea(points: ConvexDistrictPatch): number {
  let area = 0;
  const origin = points[0];
  for (let i = 1; i + 1 < points.length; i++) area += turn(origin, points[i], points[i + 1]) / 2;
  return area;
}

export function districtPolygonBounds(points: ConvexDistrictPatch): DistrictBounds {
  return { minX: Math.min(...points.map(p => p.x)), maxX: Math.max(...points.map(p => p.x)),
    minZ: Math.min(...points.map(p => p.z)), maxZ: Math.max(...points.map(p => p.z)) };
}

export function districtRectangle(bounds: DistrictBounds): ConvexDistrictPatch {
  const { minX, maxX, minZ, maxZ } = bounds;
  return [{ x: minX, z: minZ }, { x: maxX, z: minZ }, { x: maxX, z: maxZ }, { x: minX, z: maxZ }];
}

export function organicPolygonContains(points: ConvexDistrictPatch, point: DistrictPoint): boolean {
  return points.every((a, index) => turn(a, points[(index + 1) % points.length], point) >= -EPS);
}

function convexHull(points: ConvexDistrictPatch): ConvexDistrictPatch {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.z - b.z);
  const chain = (sequence: readonly DistrictPoint[]): DistrictPoint[] => {
    const vertices: DistrictPoint[] = [];
    for (const p of sequence) {
      while (vertices.length > 1 && turn(vertices[vertices.length - 2], vertices[vertices.length - 1], p) <= EPS) vertices.pop();
      vertices.push(p);
    }
    vertices.pop();
    return vertices;
  };
  return [...chain(sorted), ...chain(sorted.reverse())];
}

function splitPolygon(points: ConvexDistrictPatch, a: DistrictPoint, b: DistrictPoint): readonly [ConvexDistrictPatch, ConvexDistrictPatch] {
  const inner: DistrictPoint[] = [], outer: DistrictPoint[] = [];
  for (const [i, q] of points.entries()) {
    const p = points[(i + points.length - 1) % points.length];
    const dp = turn(a, b, p), dq = turn(a, b, q);
    if ((dp < -EPS && dq > EPS) || (dp > EPS && dq < -EPS)) {
      const ratio = dp / (dp - dq);
      const intersection = { x: p.x + ratio * (q.x - p.x), z: p.z + ratio * (q.z - p.z) };
      inner.push(intersection);
      outer.push(intersection);
    }
    if (dq >= -EPS) inner.push(q);
    if (dq <= EPS) outer.push(q);
  }
  return [inner, outer];
}

export function intersectDistrictPolygons(points: ConvexDistrictPatch, clip: ConvexDistrictPatch): ConvexDistrictPatch {
  let inside = points;
  for (const [i, start] of clip.entries()) {
    [inside] = splitPolygon(inside, start, clip[(i + 1) % clip.length]);
    if (inside.length < 3) return [];
  }
  return districtPolygonArea(inside) > EPS ? inside : [];
}

export function partitionDistrictPolygon(subject: ConvexDistrictPatch, clip: ConvexDistrictPatch): {
  readonly inside: ConvexDistrictPatch;
  readonly outside: readonly ConvexDistrictPatch[];
} {
  const outside: ConvexDistrictPatch[] = [];
  let inside = subject;
  for (const [i, start] of clip.entries()) {
    const [next, remainder] = splitPolygon(inside, start, clip[(i + 1) % clip.length]);
    if (next.length < 3 || districtPolygonArea(next) <= EPS) return { inside: [], outside: [subject] };
    if (remainder.length >= 3 && districtPolygonArea(remainder) > EPS) outside.push(remainder);
    inside = next;
  }
  return { inside, outside };
}

function strip(center: DistrictPoint, heading: DistrictPoint, from: number, to: number, halfWidth: number): ConvexDistrictPatch {
  return [framePoint(center, heading, from, -halfWidth), framePoint(center, heading, from, halfWidth),
    framePoint(center, heading, to, halfWidth), framePoint(center, heading, to, -halfWidth)];
}

function extend(polygon: ConvexDistrictPatch, distance: number): ConvexDistrictPatch {
  // A circumscribed octagon keeps the offset outside the requested curb-return width.
  const radius = distance / Math.cos(Math.PI / 8);
  return convexHull(polygon.flatMap(p => Array.from({ length: 8 }, (_, k) => {
    const angle = (k + 0.5) * Math.PI / 4;
    return { x: p.x + radius * Math.cos(angle), z: p.z + radius * Math.sin(angle) };
  })));
}

type PathPart = DistrictMovement['path'][number];
type Arc = Extract<PathPart, { kind: 'arc' }>;

function arcPose(arc: Arc, t: number, margin: number): ConvexDistrictPatch {
  const a = Math.atan2(arc.from.z - arc.center.z, arc.from.x - arc.center.x) + t * arc.sweepRadians;
  const sign = Math.sign(arc.sweepRadians);
  const radial = { x: Math.cos(a), z: Math.sin(a) };
  const p = { x: arc.center.x + arc.radius * radial.x, z: arc.center.z + arc.radius * radial.z };
  const direction = { x: -sign * radial.z, z: sign * radial.x };
  return strip(p, direction, -BODY_LENGTH - margin, BODY_LENGTH + margin, BODY_WIDTH + margin);
}

function mouthReach(center: DistrictPoint, apron: DistrictBounds, outward: DistrictPoint): number {
  return Math.min(
    outward.x === 0 ? Infinity : ((outward.x > 0 ? apron.maxX : apron.minX) - center.x) / outward.x,
    outward.z === 0 ? Infinity : ((outward.z > 0 ? apron.maxZ : apron.minZ) - center.z) / outward.z,
  );
}

const left = ({ x, z }: DistrictPoint): DistrictPoint => ({ x: -z, z: x });
const at = (point: DistrictPoint, direction: DistrictPoint, distance: number): DistrictPoint =>
  ({ x: point.x + direction.x * distance, z: point.z + direction.z * distance });

function edgeIntersection(center: DistrictPoint, a: DistrictPoint, wa: number, b: DistrictPoint, wb: number): DistrictPoint {
  const determinant = cross(a, b);
  return { x: center.x + (wa * b.z - wb * a.z) / determinant, z: center.z + (a.x * wb - b.x * wa) / determinant };
}

function movementWitnesses(movements: readonly Pick<DistrictMovement, 'path'>[], clip: ConvexDistrictPatch) {
  return movements.flatMap(({ path }) => path.flatMap(part => {
    if (part.kind === 'line') {
      const d = delta(part.to, part.from), length = Math.hypot(d.x, d.z);
      return length > EPS ? [strip(part.from, { x: d.x / length, z: d.z / length },
        -BODY_LENGTH, length + BODY_LENGTH, BODY_WIDTH)] : [];
    }
    const count = Math.max(2, Math.ceil(Math.abs(part.sweepRadians) * 48));
    const radius = Math.hypot(part.radius + BODY_WIDTH, BODY_LENGTH);
    const gap = radius * (1 - Math.cos(part.sweepRadians / (2 * count)));
    return Array.from({ length: count }, (_, i) => convexHull([
      ...arcPose(part, i / count, gap), ...arcPose(part, (i + 1) / count, gap),
    ]));
  })).map(polygon => intersectDistrictPolygons(polygon, clip)).filter(polygon => polygon.length > 0);
}

function clearsMovements(candidate: readonly ConvexDistrictPatch[], witnesses: readonly ConvexDistrictPatch[]): boolean {
  return witnesses.every(witness => {
    if (candidate.some(shape => witness.every(point => organicPolygonContains(shape, point)))) return true;
    let uncovered = [witness];
    for (const shape of candidate) {
      uncovered = uncovered.flatMap(patch => partitionDistrictPolygon(patch, shape).outside);
      if (!uncovered.length) return true;
    }
    return uncovered.every(patch => districtPolygonArea(patch) < EPS);
  });
}

function nominalReturns(center: DistrictPoint, apron: DistrictBounds, arms: readonly DistrictJunctionArm[], walkWidth: number,
  movements: readonly Pick<DistrictMovement, 'path'>[]) {
  const angleOf = (axis: DistrictPoint) => Math.atan2(axis.z, axis.x);
  const clip = districtRectangle(apron);
  const ordered = [...arms].sort((a, b) => angleOf(a.outward) - angleOf(b.outward));
  const corners = ordered.flatMap((a, index) => {
    const b = ordered[(index + 1) % ordered.length];
    const angle = (angleOf(b.outward) - angleOf(a.outward) + 2 * Math.PI) % (2 * Math.PI);
    if (Math.abs(angle - Math.PI) < EPS && Math.abs(a.halfWidth - b.halfWidth) < EPS) return [];
    if (angle <= EPS || angle >= Math.PI - EPS) throw new Error('Organic junction needs compatible neighboring road edges');
    const na = left(a.outward), nb = left({ x: -b.outward.x, z: -b.outward.z });
    const corner = edgeIntersection(center, na, a.halfWidth, nb, b.halfWidth);
    const slope = Math.tan(angle / 2);
    const available = (arm: DistrictJunctionArm, normal: DistrictPoint): number =>
      mouthReach(at(center, normal, arm.halfWidth + walkWidth), apron, arm.outward) - dot(delta(corner, center), arm.outward);
    const max = Math.min(available(a, na), available(b, nb)) * slope - 0.05;
    if (max <= walkWidth) throw new Error('Organic curb return does not fit before its road mouths');
    return [{ a, b, na, nb, corner, slope, max,
      preferred: Math.min(max, Math.max(2 * walkWidth, 4 * Math.max(a.halfWidth, b.halfWidth))) }];
  });
  const shapes = (radii: readonly number[], offset: number): ConvexDistrictPatch[] => {
    const sections = arms.map(({ outward, halfWidth }) =>
      strip(center, outward, 0, Math.max(...clip.map(point => dot(delta(point, center), outward))), halfWidth + offset));
    for (const [i, { a, b, na, nb, corner, slope }] of corners.entries()) {
      const radius = radii[i];
      const tangent = at(corner, a.outward, radius / slope);
      const pivot = at(tangent, na, radius);
      const from = angleOf({ x: -na.x, z: -na.z });
      const to = angleOf({ x: -nb.x, z: -nb.z });
      const sweep = -((from - to + 2 * Math.PI) % (2 * Math.PI));
      const step = sweep / ARC_STEPS;
      const r = radius - offset;
      const origin = edgeIntersection(center, na, a.halfWidth + offset, nb, b.halfWidth + offset);
      // Adjacent arc tangents meet at their bisector; the first and last sides stay on the exact road edges.
      const vertices = Array.from({ length: ARC_STEPS }, (_, j) => {
        const angle = from + (j + 0.5) * step;
        return at(pivot, { x: Math.cos(angle), z: Math.sin(angle) }, r / Math.cos(step / 2));
      });
      sections.push(...vertices.slice(1).map((point, j) => convexHull([origin, vertices[j], point])));
    }
    return sections;
  };
  const witnesses = movementWitnesses(movements, clip);
  const fits = (candidate: readonly ConvexDistrictPatch[]) => clearsMovements(candidate, witnesses);
  let radii = corners.map(({ preferred }) => preferred);
  if (!fits(shapes(radii, 0))) {
    radii = corners.map(({ max }) => max);
    if (!fits(shapes(radii, 0))) throw new Error('Organic junction movement does not clear its nominal road edges');
    for (const [i, { preferred, max }] of corners.entries()) {
      radii[i] = preferred;
      if (fits(shapes(radii, 0))) continue;
      let lo = preferred, hi = max;
      for (let step = 0; step < 10; step++) {
        radii[i] = (lo + hi) / 2;
        if (fits(shapes(radii, 0))) hi = radii[i];
        else lo = radii[i];
      }
      radii[i] = hi;
    }
  }
  return { road: shapes(radii, 0), sidewalk: shapes(radii, walkWidth), radii };
}

function elbowSections(center: DistrictPoint, apron: DistrictBounds, arms: readonly DistrictJunctionArm[], radius: number) {
  const [a, b] = cross(arms[0].outward, arms[1].outward) > 0 ? arms : [arms[1], arms[0]];
  const angle = Math.atan2(cross(a.outward, b.outward), dot(a.outward, b.outward));
  const sweep = Math.PI - angle;
  const { halfWidth, sidewalkWidth } = a;
  if (Math.abs(halfWidth - b.halfWidth) > EPS || Math.abs(sidewalkWidth - b.sidewalkWidth) > EPS) {
    throw new Error('Organic elbow requires matching road profiles');
  }
  const station = radius / Math.tan(angle / 2);
  const outer = halfWidth + sidewalkWidth;
  const clip = districtRectangle(apron);
  if (radius <= outer || arms.some(arm => [-outer, outer].some(side =>
    mouthReach(at(center, left(arm.outward), side), apron, arm.outward) <= station))) {
    throw new Error('Organic elbow does not fit before its road mouths');
  }
  const pivot = at(at(center, a.outward, station), left(a.outward), radius);
  const mouth = (arm: DistrictJunctionArm, sign: number) => ({
    point: at(center, arm.outward, Math.max(...clip.map(point => dot(delta(point, center), arm.outward)))),
    outward: at({ x: 0, z: 0 }, left(arm.outward), sign),
  });
  const count = Math.max(2, Math.ceil(sweep / (Math.PI / (8 * ARC_STEPS)) - EPS));
  const start = Math.atan2(-a.outward.x, a.outward.z);
  const bend = Array.from({ length: count + 1 }, (_, i) => {
    const phi = start - sweep * i / count;
    const outward = { x: Math.cos(phi), z: Math.sin(phi) };
    return { point: at(pivot, outward, radius), outward };
  });
  const sections = [mouth(a, -1), ...bend, mouth(b, 1)];
  const band = (outside: number, inside: number) => sections.slice(1).map((next, i) => {
    const prev = sections[i];
    return [at(prev.point, prev.outward, outside), at(prev.point, prev.outward, inside),
      at(next.point, next.outward, inside), at(next.point, next.outward, outside)];
  });
  return { sections, pavement: band(halfWidth, -halfWidth),
    walk: [...band(outer, halfWidth), ...band(-halfWidth, -outer)], corridor: band(outer, -outer) };
}

export function organicJunctionLayout(center: DistrictPoint, apron: DistrictBounds, arms: readonly DistrictJunctionArm[],
  movements: readonly Pick<DistrictMovement, 'path'>[], elbowRadius = DISTRICT_ELBOW_RADIUS) {
  if (!arms.length) throw new Error('Organic junction needs at least one incident mouth');
  const classify = arms.length === 1 ? 'terminal' : arms.length === 4 ? 'four-way' : arms.length === 3 ? 'tee'
    : Math.abs(cross(arms[0].outward, arms[1].outward)) < EPS && dot(arms[0].outward, arms[1].outward) < 0
      ? 'straight' : 'elbow';
  let open = [districtRectangle(apron)];
  function cover(shapes: readonly ConvexDistrictPatch[]): readonly ConvexDistrictPatch[] {
    const laid: ConvexDistrictPatch[] = [];
    for (const shape of shapes) open = open.flatMap(patch => {
      const { inside, outside } = partitionDistrictPolygon(patch, shape);
      if (inside.length) laid.push(inside);
      return outside;
    });
    return laid;
  }
  const sidewalkWidth = Math.min(...arms.map(arm => arm.sidewalkWidth));
  if (classify === 'tee' || classify === 'four-way') {
    const { road, sidewalk, radii } = nominalReturns(center, apron, arms, sidewalkWidth, movements);
    const pavement = cover(road), walk = cover(sidewalk);
    return { classify, pavement, walk, landscape: open, returnRadii: radii };
  }
  if (classify === 'elbow') {
    const { sections, pavement, walk, corridor } = elbowSections(center, apron, arms, elbowRadius);
    const clip = districtRectangle(apron);
    const clipped = (pieces: readonly ConvexDistrictPatch[]): readonly ConvexDistrictPatch[] => pieces.map(p => intersectDistrictPolygons(p, clip))
      .filter(p => p.length > 0);
    cover(corridor);
    return { classify, pavement: clipped(pavement), walk: clipped(walk), landscape: open, returnRadii: [], elbow: sections };
  }

  const pieces = movements.flatMap(({ path }) => path.flatMap(part => {
    if (part.kind !== 'line') return [];
    const tangent = delta(part.to, part.from), length = Math.hypot(tangent.x, tangent.z);
    return length <= EPS ? [] : [strip(part.from, { x: tangent.x / length, z: tangent.z / length },
      -BODY_LENGTH, length + BODY_LENGTH, BODY_WIDTH)];
  }));
  for (const { outward, halfWidth } of arms) {
    pieces.push(strip(center, outward, 0, mouthReach(center, apron, outward), halfWidth));
    if (classify !== 'terminal') continue;
    const rounded = Array.from({ length: ARC_STEPS + 1 }, (_, step) => {
      const a = Math.PI * step / ARC_STEPS;
      return framePoint(center, outward, -halfWidth * Math.sin(a), -halfWidth * Math.cos(a));
    });
    pieces.push(convexHull(rounded));
  }
  const pavement = cover(pieces);
  const walk = cover(pieces.map(piece => extend(piece, sidewalkWidth)));
  return { classify, pavement, walk, landscape: open, returnRadii: [] };
}
