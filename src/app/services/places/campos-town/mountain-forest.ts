import { MathUtils, type Group, type Object3D } from 'three';
import type { RoadTree } from '../real-road/road-landscape';
import type { ForestAssets } from './forest-assets';
import type { ForestPlanting, Tree } from './forest-planting';
import { grove } from './town-habitat';

type Origin = { x: number; y: number; z: number };
export type TreeRule = (plants: ForestPlanting, origin?: Origin) => RoadTree;

export interface MountainForest {
  assets: ForestAssets;
  origin?: Origin;
  root?: Group;
  highway?: boolean;
  /** Draws a tile's trees past the reach of the living forest. */
  distant?: (trees: readonly Tree[]) => Object3D | undefined;
}

export function mountainTrees(plants: ForestPlanting, origin: Origin = { x: 0, y: 0, z: 0 }): RoadTree {
  return (flora, x, y, z, size, width, height, yaw, roll) => {
    const elevation = y - origin.y;
    const wood = grove(x - origin.x, z - origin.z);
    const high = MathUtils.smoothstep(elevation, -680, -40);
    const mixed = high * (.32 + .62 * wood);
    if (roll < mixed) return plants.place(flora, 0, x, y - .4, z, yaw, width, height * 1.57 + .4);
    const pine = roll < mixed + .12 + MathUtils.smoothstep(elevation, -940, -420) * (.06 + .12 * wood);
    plants.place(flora, pine ? 1 : 2, x, y, z, yaw, pine ? width * .85 : width,
      (pine ? 3.78 : 3.24) * size + height * (pine ? 1.03 : .81));
  };
}

// Minho hills: maritime pine and broadleaf, no araucaria.
export function rallyTrees(plants: ForestPlanting): RoadTree {
  return (flora, x, y, z, size, width, height, yaw, roll) => {
    const pine = roll < .62;
    plants.place(flora, pine ? 1 : 2, x, y, z, yaw, pine ? width * .85 : width, (pine ? 3.78 : 3.24) * size + height * (pine ? 1.03 : .81));
  };
}

export function highwayTrees(plants: ForestPlanting): RoadTree {
  return (flora, x, y, z, size, width, height, yaw, roll) => {
    const pine = roll < .2;
    flora.quad('pilotContact', x, y + .012, z, width, width);
    plants.treeAt(pine ? 1 : 2, x, y, z, yaw, 3.24 * size + height * (pine ? 1.03 : .81));
  };
}
