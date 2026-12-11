import assert from 'node:assert/strict';

export interface Point { x: number; z: number }
export interface Box { minX: number; minZ: number; maxX: number; maxZ: number }

export function strictOverlap(a: Box, b: Box) {
  return Math.min(a.maxX, b.maxX) > Math.max(a.minX, b.minX)
    && Math.min(a.maxZ, b.maxZ) > Math.max(a.minZ, b.minZ);
}

export function contains(box: Box, point: Point) {
  return box.minX <= point.x && point.x <= box.maxX && box.minZ <= point.z && point.z <= box.maxZ;
}

export function area(polygon: readonly Point[]) {
  if (polygon.length < 3) return 0;
  const pivot = polygon[0];
  let twice = 0;
  for (let i = 1; i + 1 < polygon.length; ++i) {
    const a = polygon[i];
    const b = polygon[i + 1];
    twice += (a.x - pivot.x) * (b.z - pivot.z) - (a.z - pivot.z) * (b.x - pivot.x);
  }
  return Math.abs(twice / 2);
}

export function boxArea(box: Box) {
  return (box.maxX - box.minX) * (box.maxZ - box.minZ);
}

export function cellBox(i: number, j: number, size = 80): Box {
  return { minX: (i - 0.5) * size, minZ: (j - 0.5) * size, maxX: (i + 0.5) * size, maxZ: (j + 0.5) * size };
}

export function intersect(a: Box, b: Box): Box | null {
  if (!strictOverlap(a, b)) return null;
  return { minX: Math.max(a.minX, b.minX), minZ: Math.max(a.minZ, b.minZ),
    maxX: Math.min(a.maxX, b.maxX), maxZ: Math.min(a.maxZ, b.maxZ) };
}

type Clip = { axis: keyof Point; limit: number; sign: number };

function clipLine(polygon: readonly Point[], {axis, limit, sign}: Clip) {
  const result: Point[] = [];
  for (let i = 0; i < polygon.length; ++i) {
    const start = polygon[i];
    const end = polygon[(i + 1) % polygon.length];
    const a = sign * (start[axis] - limit);
    const b = sign * (end[axis] - limit);
    if (a >= 0) result.push(start);
    if ((a >= 0) !== (b >= 0)) {
      const u = a / (a - b);
      result.push({ x: start.x + u * (end.x - start.x), z: start.z + u * (end.z - start.z), [axis]: limit });
    }
  }
  return result;
}

export function clipArea(polygon: readonly Point[], box: Box) {
  return area([
    {axis: 'x', limit: box.minX, sign: 1},
    {axis: 'z', limit: box.minZ, sign: 1},
    {axis: 'x', limit: box.maxX, sign: -1},
    {axis: 'z', limit: box.maxZ, sign: -1},
  ].reduce((remaining, clip) => clipLine(remaining, clip as Clip), polygon));
}

export function vehicleBox(point: Point, tangent: Point, length: number, width: number): Point[] {
  return [[-1,-1], [1,-1], [1,1], [-1,1]].map(([l,w]) => ({
    x: point.x + (tangent.x * l * length + tangent.z * w * width) / 2,
    z: point.z + (tangent.z * l * length - tangent.x * w * width) / 2,
  }));
}

export function graphReachable(start: string, links: ReadonlyMap<string, readonly string[]>) {
  const stack = [start];
  const visited = new Set<string>();
  while (stack.length) {
    const next = stack.pop()!;
    if (visited.has(next)) continue;
    visited.add(next);
    stack.push(...(links.get(next) ?? []));
  }
  return visited;
}

export function deepFrozen(value: unknown, seen = new Set<object>()) {
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  assert(Object.isFrozen(value));
  for (const child of Object.values(value)) deepFrozen(child, seen);
}

assert.equal(clipArea(vehicleBox({x:0,z:0},{x:1,z:0},2,2), {minX:0,minZ:0,maxX:1,maxZ:1}), 1);
assert.equal(clipArea(vehicleBox({x:0,z:0},{x:1,z:0},2,2), {minX:1,minZ:1,maxX:2,maxZ:2}), 0);

export function positiveFiniteBox(a: Box) {
  assert([a.minX, a.maxX, a.minZ, a.maxZ].every(Number.isFinite));
  assert(a.maxX > a.minX && a.maxZ > a.minZ);
}

export function samePoint(a: Point, b: Point, scale = 1) {
  const tol = 1e-8 * scale;
  assert(Math.abs(a.x - b.x) < tol && Math.abs(a.z - b.z) < tol,
    JSON.stringify({a,b,tol}));
}

export const interpolate = (a: Point, b: Point, u: number): Point => ({
  x: a.x + (b.x - a.x) * u,
  z: a.z + (b.z - a.z) * u,
});

export const subtract = (a: Point, b: Point): Point => ({ x: a.x - b.x, z: a.z - b.z });

export function unit(vector: Point): Point {
  const length = Math.hypot(vector.x, vector.z);
  assert(length > 0);
  return { x: vector.x / length, z: vector.z / length };
}

export function assertContainsUnion(polygon: readonly Point[], boxes: readonly Box[], label: unknown) {
  const covered = boxes.reduce((total, box) => total + clipArea(polygon, box), 0);
  const expected = area(polygon);
  assert(Math.abs(covered - expected) <= 1e-6, JSON.stringify({ label, polygon, covered, expected }));
}
