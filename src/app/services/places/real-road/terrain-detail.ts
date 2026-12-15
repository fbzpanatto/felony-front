import type { BufferAttribute, InterleavedBufferAttribute } from 'three';

export function* refineTerrain(vertices: number[], colors: number[], rock: number[], soil: number[], indices: number[],
  columns: number, refine: (x: number, z: number) => boolean, height: (x: number, z: number) => number) {
  const count = vertices.length / 3;
  const row = new Int32Array(columns);
  let right = -1;
  const fans = new Map<number, number>();
  function midpoint(a: number, b: number, required = false) {
    const x = (vertices[3*a] + vertices[3*b]) / 2;
    const z = (vertices[3*a+2] + vertices[3*b+2]) / 2;
    if (!required && !refine(x,z)) return -1;
    const index = vertices.length / 3;
    vertices.push(x,height(x,z),z);
    for (let i = 0; i < 3; i++) colors.push((colors[3*a+i]+colors[3*b+i])/2);
    rock.push((rock[a]+rock[b])/2);
    soil.push((soil[a]+soil[b])/2);
    return index;
  }

  // Both sides of an edge must split at the same point, even across tile boundaries.
  for (let a = 0; a < count-columns; a++) {
    if (a && a % 1024 === 0) yield;
    if ((a+1) % columns === 0) continue;
    const b = a+columns, c = b+1, d = a+1;
    const col = a % columns;
    const ab = col ? right : midpoint(a,b), da = a >= columns ? row[col] : midpoint(d,a);
    const bc = midpoint(b,c), cd = midpoint(c,d);
    row[col] = bc;
    right = cd;
    const center = midpoint(a,c,Math.max(ab,bc,cd,da) >= 0);
    if (center < 0) {
      indices.push(a,b,d,d,b,c);
      continue;
    }
    fans.set(a,indices.length);
    const ring = [a,ab,b,bc,c,cd,d,da].filter(i => i >= 0);
    for (let i = 0; i < ring.length; i++) indices.push(center,ring[i],ring[(i+1)%ring.length]);
  }
  return fans;
}

export function fanHeight(start: number, index: BufferAttribute, p: BufferAttribute | InterleavedBufferAttribute,
  x: number, z: number) {
  const center = index.getX(start);
  const dx = x-p.getX(center), dz = z-p.getZ(center);
  for (let i = start; i < index.count && index.getX(i) === center; i += 3) {
    const a = index.getX(i+1), b = index.getX(i+2);
    const ax = p.getX(a)-p.getX(center), az = p.getZ(a)-p.getZ(center);
    const bx = p.getX(b)-p.getX(center), bz = p.getZ(b)-p.getZ(center);
    const det = ax*bz-az*bx;
    const u = (dx*bz-dz*bx)/det, v = (dz*ax-dx*az)/det;
    if (u >= 0 && v >= 0) return (1-u-v)*p.getY(center) + u*p.getY(a) + v*p.getY(b);
  }
  throw new Error('Incomplete terrain fan');
}
