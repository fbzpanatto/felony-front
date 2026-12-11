import assert from 'node:assert/strict';

export interface Point { x: number; z: number }
export interface Box { minX: number; maxX: number; minZ: number; maxZ: number }
export interface Cell { i: number; j: number }
export const TOLERANCE = 1e-7;

export function positive(box: Box) {
  return [box.minX, box.minZ, box.maxX, box.maxZ].every(Number.isFinite) && box.minX < box.maxX && box.minZ < box.maxZ;
}

export function intersection(a: Box, b: Box): Box | undefined {
  const overlap = {minX: Math.max(a.minX,b.minX), maxX: Math.min(a.maxX,b.maxX), minZ: Math.max(a.minZ,b.minZ), maxZ: Math.min(a.maxZ,b.maxZ)};
  return positive(overlap) ? overlap : undefined;
}

export function area(box: Box) { return (box.maxX-box.minX)*(box.maxZ-box.minZ); }

export function containsPoint(box: Box, point: Point, epsilon = TOLERANCE) {
  return point.x >= box.minX-epsilon && point.x <= box.maxX+epsilon && point.z >= box.minZ-epsilon && point.z <= box.maxZ+epsilon;
}

export function containsBox(parent: Box, child: Box) {
  return positive(child) && containsPoint(parent,{x:child.minX,z:child.minZ}) && containsPoint(parent,{x:child.maxX,z:child.maxZ});
}

export function overlaps(a: Box, b: Box, epsilon = TOLERANCE) {
  const overlap = intersection(a, b);
  return overlap !== undefined && overlap.maxX-overlap.minX > epsilon && overlap.maxZ-overlap.minZ > epsilon;
}

export function around(a: Point, b: Point, widthX: number, widthZ = widthX): Box {
  return {minX:Math.min(a.x,b.x)-widthX/2, maxX:Math.max(a.x,b.x)+widthX/2,
    minZ:Math.min(a.z,b.z)-widthZ/2,maxZ:Math.max(a.z,b.z)+widthZ/2};
}

export function districtCell(point: Point): Cell {
  return {i:Math.floor((point.x+40)/80) || 0,j:Math.floor((point.z+40)/80) || 0};
}

export function cellBox({i,j}: Cell): Box {
  return {minX:i*80-40,maxX:i*80+40,minZ:j*80-40,maxZ:j*80+40};
}

export function requiredCells(box: Box): Cell[] {
  const first = districtCell({x:box.minX,z:box.minZ});
  const last = districtCell({x:box.maxX,z:box.maxZ});
  const cells: Cell[] = [];
  for (let i=first.i;i<=last.i;i++) for (let j=first.j;j<=last.j;j++) if (intersection(box,cellBox({i,j}))) cells.push({i,j});
  return cells;
}

export function deepFrozen(value: unknown) {
  if (value !== null && typeof value === 'object') {
    assert(Object.isFrozen(value));
    for (const item of Object.values(value)) deepFrozen(item);
  }
}

export function near(a: Point, b: Point, limit = TOLERANCE) {
  return Math.hypot(a.x-b.x,a.z-b.z) <= limit;
}

export function onSegment(a: Point, b: Point, probe: Point) {
  const span = Math.hypot(a.x-b.x,a.z-b.z);
  return Math.abs(span-Math.hypot(a.x-probe.x,a.z-probe.z)-Math.hypot(b.x-probe.x,b.z-probe.z)) <= TOLERANCE;
}

export function samplesAlong(a: Point,b: Point, spacing=0.15): Point[] {
  const count = Math.max(1,Math.ceil(Math.hypot(a.x-b.x,a.z-b.z)/spacing));
  return Array.from({length:count+1},(_,i)=>({x:a.x+(b.x-a.x)*i/count,z:a.z+(b.z-a.z)*i/count}));
}

export function polygonArea(points:readonly Point[]) {
  if (points.length<3) return 0;
  const origin=points[0];
  let twice=0;
  for (let i=1;i<points.length-1;i++) {
    const a=points[i],b=points[i+1];
    twice+=(a.x-origin.x)*(b.z-origin.z)-(b.x-origin.x)*(a.z-origin.z);
  }
  return Math.abs(twice)/2;
}
export function polygonInside(points:readonly Point[], box:Box) {
  let shape=[...points];
  for (const [axis,edge,sign] of [['x',box.minX,1],['x',box.maxX,-1],['z',box.minZ,1],['z',box.maxZ,-1]] as const) {
    const next:Point[]=[];
    for(let i=0;i<shape.length;i++) {
      const a=shape[i],b=shape[(i+1)%shape.length];
      const aInside=sign*(a[axis]-edge)>=0,bInside=sign*(b[axis]-edge)>=0;
      if(aInside!==bInside) {
        const t=(edge-a[axis])/(b[axis]-a[axis]);
        const crossing={x:a.x+t*(b.x-a.x),z:a.z+t*(b.z-a.z)};
        crossing[axis]=edge;
        next.push(crossing);
      }
      if(bInside) next.push(b);
    }
    shape=next;
  }
  return polygonArea(shape);
}
