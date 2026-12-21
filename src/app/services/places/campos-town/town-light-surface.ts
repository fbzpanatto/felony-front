import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import type { TownWorld } from './town-world';

export function lightSurfaceY(world: TownWorld, worldX: number, worldZ: number): number | null {
  const TOP = world.origin;
  const x = worldX - TOP.x, z = worldZ - TOP.z;
  if (!world.pack.tile(Math.round(x/W), Math.round(z/D))) return null;
  const edge = world.pack.clearance(x,z);
  // Extend the pavement under the light grid so the recessed road bed cannot clip the curb.
  if (edge > 5) return null;
  return TOP.y + world.grade.at(x,z) + (edge > -2.2 ? .16 : 0);
}
