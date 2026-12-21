import { MathUtils, type Object3D } from 'three';
import { TAUBATE, TILE_DEPTH_M } from '../../models/world-descriptor';

type Point = { readonly x: number; readonly z: number };
type Axis = readonly { readonly p: Point; readonly meters: number }[];
const highways = new WeakMap<Object3D, (x: number, z: number) => number>();
const reach = 320;

export function registerHighwaySky(scene: Object3D, portal: Point, ...axes: Axis[]): () => void {
  const rows = new Map<number, Point[]>();
  for (const axis of axes) {
    let previous = -Infinity;
    for (const { p, meters } of axis) {
      if (p.z < TAUBATE.z - reach || meters - previous < 32) continue;
      previous = meters;
      const row = Math.floor(p.z / reach);
      for (let i = row - 1; i <= row + 1; i++) {
        const points = rows.get(i) ?? [];
        points.push(p);
        rows.set(i, points);
      }
    }
  }
  const coverage = (x: number, z: number) => {
    const points = rows.get(Math.floor(z / reach));
    if (!points || z < TAUBATE.z - reach) return 0;
    // The highway only turns west of the portal after clearing the northern city tiles.
    const entrance = Math.max(MathUtils.smoothstep(x - portal.x, 0, 100),
      MathUtils.smoothstep(portal.z - z, 7 * TILE_DEPTH_M, 8 * TILE_DEPTH_M));
    if (!entrance) return 0;
    let nearest = reach * reach;
    for (const p of points) nearest = Math.min(nearest, (x - p.x)**2 + (z - p.z)**2);
    return entrance * (1 - MathUtils.smoothstep(Math.sqrt(nearest), 150, reach))
      * (1 - MathUtils.smoothstep(TAUBATE.z - z, 96, reach));
  };
  highways.set(scene, coverage);
  return () => { if (highways.get(scene) === coverage) highways.delete(scene); };
}

export function highwaySkyWeight(scene: Object3D | null, x: number, z: number): number {
  return scene ? highways.get(scene)?.(x, z) ?? 0 : 0;
}

// The nearest painted ridge is a ring of radius 23 km. Keep the valley viewpoint inside it.
export function valleyParallax(z: number): number {
  const distance = Math.max(0, z - TAUBATE.z);
  return 6600 * Math.tanh(distance / 6600) - distance;
}
