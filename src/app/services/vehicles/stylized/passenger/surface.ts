import * as THREE from 'three';
import { Pt, Pt3, Vec3 } from '../types';

export type SurfaceMap = (u: number, v: number) => Pt3;

export function samples(from: number, to: number, steps: number): number[] {
  return Array.from({ length: steps + 1 }, (_, i) => from + (to - from) * i / steps);
}

function surfaceNormal(map: SurfaceMap, u: number, v: number): THREE.Vector3 {
  const e = 0.00001;
  const du = new THREE.Vector3(...map(u + e, v)).sub(new THREE.Vector3(...map(u - e, v)));
  const dv = new THREE.Vector3(...map(u, v + e)).sub(new THREE.Vector3(...map(u, v - e)));
  const n = du.cross(dv);
  return n.normalize();
}

export function mappedGeometry(points: readonly Pt[], indices: readonly number[], map: SurfaceMap, outward: Vec3): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const target = new THREE.Vector3(...outward).normalize();
  const center = points.reduce((sum, p) => sum.add(new THREE.Vector2(p[0], p[1])), new THREE.Vector2()).divideScalar(points.length);
  let facing = surfaceNormal(map, center.x, center.y).dot(target);
  if (Math.abs(facing) < 1e-8) {
    for (const [u, v] of points) {
      facing = surfaceNormal(map, u, v).dot(target);
      if (Math.abs(facing) >= 1e-8) break;
    }
  }
  const orientation = facing < 0 ? -1 : 1;
  for (const [u, v] of points) {
    positions.push(...map(u, v));
    const n = surfaceNormal(map, u, v);
    if (n.lengthSq() < 1e-20) n.copy(target);
    else n.multiplyScalar(orientation);
    normals.push(n.x, n.y, n.z);
  }
  const oriented = [...indices];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < oriented.length; i += 3) {
    const ia = oriented[i] * 3;
    const ib = oriented[i + 1] * 3;
    const ic = oriented[i + 2] * 3;
    a.fromArray(positions, ia);
    b.fromArray(positions, ib).sub(a);
    c.fromArray(positions, ic).sub(a);
    if (b.cross(c).dot(a.fromArray(normals, ia)) < 0) [oriented[i + 1], oriented[i + 2]] = [oriented[i + 2], oriented[i + 1]];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(oriented);
  return geo;
}

export function surfaceGrid(us: readonly number[], vs: readonly number[], map: SurfaceMap, outward: Vec3): THREE.BufferGeometry {
  const points: Pt[] = [];
  const indices: number[] = [];
  for (const u of us) for (const v of vs) points.push([u, v]);
  for (let i = 0; i < us.length - 1; i++) {
    for (let j = 0; j < vs.length - 1; j++) {
      const a = i * vs.length + j;
      indices.push(a, a + 1, a + vs.length, a + 1, a + vs.length + 1, a + vs.length);
    }
  }
  return mappedGeometry(points, indices, map, outward);
}

export function surfacePolygon(outline: readonly Pt[], holes: readonly (readonly Pt[])[], map: SurfaceMap, outward: Vec3): THREE.BufferGeometry {
  const vectors = (poly: readonly Pt[]): THREE.Vector2[] => poly.map(([u, v]) => new THREE.Vector2(u, v));
  const indices = THREE.ShapeUtils.triangulateShape(vectors(outline), holes.map(vectors)).flat();
  return mappedGeometry([...outline, ...holes.flat()], indices, map, outward);
}
