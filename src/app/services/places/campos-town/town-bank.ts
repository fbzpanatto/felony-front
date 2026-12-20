import { MathUtils } from 'three';
import { TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import { TERRAIN_STEP as STEP } from '../real-road/road-mesh';
import { BANK_REACH } from './town-earthworks';
import type { TownTile } from './town-pack';
import type { TownWorld } from './town-world';
import type { RealRoad } from '../real-road/real-road';

const WIDTH = W / STEP + 5;
const KERNEL = [1, 2, 3, 2, 1] as const;

export function townBank(world: TownWorld, tile: TownTile, source: (x: number, z: number) => number) {
  // The halo is sampled in world coordinates so adjacent tiles agree before either is mounted.
  const rows = new Float64Array(WIDTH * KERNEL.length);
  const tags = new Float64Array(KERNEL.length).fill(Infinity);
  function row(z: number) {
    const slot = ((z / STEP) % KERNEL.length + KERNEL.length) % KERNEL.length;
    const start = slot * WIDTH;
    if (tags[slot] !== z) {
      tags[slot] = z;
      for (let i = 0; i < WIDTH; i++) rows[start+i] = source(tile.minX + (i-2)*STEP, z);
    }
    return start;
  }
  return (x: number, z: number, near?: ReturnType<RealRoad['sample']>) => {
    if (!near) return source(x,z);
    const i = (x-tile.minX)/STEP;
    const mid = row(z)+i+2;
    const center = rows[mid];
    const edge = near.offset;
    if (near.radius || edge <= 5 || edge >= BANK_REACH || world.pack.onTerrace(x,z)) return center;
    let sum = 0;
    for (let j = 0; j < KERNEL.length; j++) {
      const k = row(z+(j-2)*STEP)+i;
      sum += KERNEL[j]*(rows[k]+2*rows[k+1]+3*rows[k+2]+2*rows[k+3]+rows[k+4]);
    }
    const slope = Math.hypot(rows[mid+1]-rows[mid-1], rows[row(z+STEP)+i+2]-rows[row(z-STEP)+i+2]) / (2*STEP);
    near.cut = MathUtils.smoothstep(slope, .58, 1.35) * .78;
    const weight = MathUtils.smoothstep(edge,5,10) * (1-MathUtils.smoothstep(edge,21,BANK_REACH));
    return MathUtils.lerp(center,sum/81,weight);
  };
}
