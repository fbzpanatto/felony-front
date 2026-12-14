import { MathUtils } from 'three';
import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import type { TownPack } from './town-pack';

const REACH = 120;

export class SummitBlend {
  private readonly neighbors: { x: number; z: number }[] = [];

  constructor(pack: TownPack, covers: (i: number, j: number) => boolean) {
    const seen = new Set<number>();
    for (const tile of pack.manifest.tiles) {
      for (let i = tile.i - 1; i <= tile.i + 1; i++) {
        for (let j = tile.j - 1; j <= tile.j + 1; j++) {
          const id = i * 4096 + j;
          if (seen.has(id) || pack.tile(i,j) || !covers(i,j)) continue;
          seen.add(id);
          this.neighbors.push({ x: i * W, z: j * D });
        }
      }
    }
  }

  weight(x: number, z: number) {
    if (z <= 0) return 0;
    let distance = REACH * REACH;
    for (const neighbor of this.neighbors) {
      const dx = Math.max(0, Math.abs(x - neighbor.x) - W / 2);
      const dz = Math.max(0, Math.abs(z - neighbor.z) - D / 2);
      distance = Math.min(distance, dx * dx + dz * dz);
    }
    return 1 - MathUtils.smoothstep(Math.sqrt(distance), 4, REACH);
  }
}
