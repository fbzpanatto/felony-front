import { MathUtils } from 'three';
import { CELL, key, lakeDistance, type TownWater } from './town-water';

// Render only. Reaches already run downhill, including reversed surveys and flat stations.
export function currentAt(water: TownWater, x: number, z: number): [number,number] {
  const cell = water.cells.get(key(Math.floor(x/CELL),Math.floor(z/CELL)));
  if (!cell) return [0,0];
  let edge = Infinity, u = 0, v = 0;
  for (const { a,b,inv,radius } of cell.reaches) {
    const dx = b.x-a.x, dz = b.z-a.z;
    const t = MathUtils.clamp(((x-a.x)*dx+(z-a.z)*dz)*inv,0,1);
    const gap = Math.hypot(x-a.x-dx*t,z-a.z-dz*t)-radius;
    if (gap >= edge) continue;
    const scale = Math.sqrt(inv);
    const grade = (a.level-b.level)*scale;
    const speed = .62 + .48*MathUtils.smoothstep(grade,0,.045);
    u = dx*scale*speed;
    v = dz*scale*speed;
    edge = gap;
  }
  for (const lake of cell.lakes) {
    if (lakeDistance(lake.ring,x,z) <= edge) return [0,0];
  }
  return [u,v];
}
