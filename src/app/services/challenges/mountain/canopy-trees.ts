import * as T from 'three';
import { hash3 } from '../../../models/utils';
import { animeTreeCards } from '../../places/campos-town/anime-tree-cards';
import { ForestPlanting } from '../../places/campos-town/forest-planting';
import { forestHandoff } from '../../places/campos-town/forest-sector';
import { mountainPlaces } from '../../places/real-road/road-places';
import type { RealRoad } from '../../places/real-road/real-road';
import { mountainOrigin } from './campos-data';
import { cardMesh, REACH, TILE } from './far-view';

/** Rows of trees across one tile, and the tiles of far forest on each side of the car. */
const ROWS = 14;
export const CANOPY_REACH = REACH + 2;
const ROAD_GAP = 42;
const CLIFF = 1.25;

let cards: T.ShaderMaterial | undefined;

/**
 * One tile of the closed forest on the slopes around the road. It appears past the living forest and stands on
 * the painted canopy, which goes on alone beyond it, so the ridges end in crowns instead of a clean line.
 */
export function canopyTile(road: RealRoad, label: string, ix: number, iz: number, heightAt: (x: number, z: number) => number): T.InstancedMesh | undefined {
  const plants = new ForestPlanting(false), plant = mountainPlaces[label]!.trees(plants, mountainOrigin);
  for (let i = 0; i < ROWS; i++) for (let j = 0; j < ROWS; j++) {
    const seedX = ix * ROWS + i, seedZ = iz * ROWS + j, dice = (salt: number) => hash3(seedX, seedZ, 300 + salt);
    const x = (ix + (i + .1 + .8 * dice(0)) / ROWS) * TILE, z = (iz + (j + .1 + .8 * dice(1)) / ROWS) * TILE;
    const near = road.sample(x, z);
    if (near.offset - near.radius < ROAD_GAP) continue;
    const y = heightAt(x, z);
    if (Math.hypot(heightAt(x + 6, z) - y, heightAt(x, z + 6) - y) > 6 * CLIFF) continue;
    plant(undefined!, x, y - .9, z, 1 + .5 * dice(2), 4, 6 + 4 * dice(3), 6.283 * dice(4), dice(5));
  }
  if (!plants.trees.length) return;
  cards ??= animeTreeCards({ origin: forestHandoff.origin, reach: { value: 330 }, rim: { value: (CANOPY_REACH + .5) * TILE - TILE / 2 } });
  const mesh = cardMesh(plants.trees, cards);
  mesh.name = 'Serra · Mata das encostas';
  return mesh;
}
