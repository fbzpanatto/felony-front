import type { RoadSection } from './real-road';
import { triangleHeight } from './road-surface-index';

export function spanHeight(a: RoadSection, b: RoadSection, x: number, z: number,
  leftA = -a.radius, leftB = -b.radius, rightA = a.radius, rightB = b.radius, lift = 0): number {
  const ax = Math.fround(a.p.x + a.tz*leftA), az = Math.fround(a.p.z - a.tx*leftA);
  const bx = Math.fround(b.p.x + b.tz*leftB), bz = Math.fround(b.p.z - b.tx*leftB);
  const cx = Math.fround(a.p.x + a.tz*rightA), cz = Math.fround(a.p.z - a.tx*rightA);
  const y = Math.fround(a.p.y + lift), end = Math.fround(b.p.y + lift);
  const reversed = leftA > rightA;
  const first = reversed ? triangleHeight(x,z, ax,y,az, cx,y,cz, bx,end,bz) : triangleHeight(x,z, ax,y,az, bx,end,bz, cx,y,cz);
  if (first !== -Infinity) return first;
  const dx = Math.fround(b.p.x + b.tz*rightB), dz = Math.fround(b.p.z - b.tx*rightB);
  return reversed ? triangleHeight(x,z, cx,y,cz, dx,end,dz, bx,end,bz) : triangleHeight(x,z, cx,y,cz, bx,end,bz, dx,end,dz);
}

function pointHeight(sections: readonly RoadSection[], i: number, start: number, x: number, z: number): number | null {
  let y = i >= start ? spanHeight(sections[i],sections[i+1],x,z) : -Infinity;
  // Float32 pavement seams can fall on the opposite side of the survey station.
  if (y === -Infinity && i > start) y = spanHeight(sections[i-1],sections[i],x,z);
  if (y === -Infinity && i+2 < sections.length) y = spanHeight(sections[i+1],sections[i+2],x,z);
  return y === -Infinity ? null : y;
}

export function stripHeight(sections: readonly RoadSection[], i: number, start: number,
  x: number, z: number, dx: number, dz: number): number | null {
  // Straddle a tire contact patch without changing the distance between axle centers.
  if (dx || dz) {
    const front = pointHeight(sections,i,start,x+dx,z+dz);
    const rear = pointHeight(sections,i,start,x-dx,z-dz);
    if (front !== null && rear !== null) return (front+rear)/2;
  }
  return pointHeight(sections,i,start,x,z);
}
