import { mountainTrees } from './mountain-forest';
import type { ForestPlanting } from './forest-planting';
import type { RoadVerge } from '../real-road/road-landscape';
import { grove } from './town-habitat';
import type { SummitBlend } from './summit-blend';
import { MathUtils } from 'three';
import { hash2 } from '../../../models/utils';
import { FICUS, PINE } from '../../city/flora';
import { PILOT_CROWN, PILOT_TRUNK, pilotShrub, pilotTree } from '../../city/pilot-flora';
import type { TownTile } from './town-pack';
import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';

type Flora = Parameters<typeof pilotTree>[0];

function araucaria(flora: Flora, x: number, y: number, z: number, width: number, height: number, yaw: number) {
  const stem = height * 1.25;
  const radius = width * .036;
  flora.quad('pilotContact', x, y + .012, z, width, width);
  flora.geo('pilotBark', PILOT_TRUNK, x, y + stem / 2 - .2, z, radius, stem + .4, radius);
  for (let j = 0; j < 9; j++) {
    const outer = j < 6;
    const angle = yaw + (outer ? j * Math.PI / 3 : (j - 6) * 2 * Math.PI / 3 + .51);
    const variation = hash2(Math.round(x * 31) + j * 7, Math.round(z * 29) - j * 3);
    const reach = width * (outer ? .39 + variation * .08 : .13);
    const spread = width * (.28 + variation * .07);
    const lift = height * (outer ? .07 + .11 * variation : .015);
    flora.geo('pilotLeaf' + Math.floor(variation * 4), PILOT_CROWN,
      x + Math.cos(angle) * reach, y + stem + lift, z + Math.sin(angle) * reach,
      spread, height * (.14 + .05 * variation), spread, angle + j * .346);
  }
}

export function townForest(tile: TownTile, altitudeOffset: number, blend?: SummitBlend, planting?: ForestPlanting) {
  const summit = planting && mountainTrees(planting);
  const cols = W / 10 + 1;
  return (flora: Flora, x: number, y: number, z: number, size: number, width: number, height: number, yaw: number, roll: number, verge?: RoadVerge) => {
    const weight = blend?.weight(x,z) ?? 0;
    if (weight && hash2(Math.round(x * 10), Math.round(z * 10)) < weight) {
      if (summit) return summit(flora, x, y, z, size, width, height, yaw, roll);
      return pilotTree(flora, roll < .2 ? PINE : FICUS, x, y, z, 2.4 * size, width, height, yaw);
    }
    const i = MathUtils.clamp(Math.round((x - tile.minX) / 10), 1, cols - 2);
    const j = MathUtils.clamp(Math.round((z - tile.minZ) / 10), 1, D / 10 - 1);
    const n = j * cols + i, h = tile.h;
    const slope = Math.hypot(h[n + 1] - h[n - 1], h[n + cols] - h[n - cols]) / 200;
    const elevation = h[n] / 10 + altitudeOffset;
    const high = MathUtils.smoothstep(elevation, 1708, 1770);
    const meadow = high * (1 - MathUtils.smoothstep(slope, .08, .26));
    if (roll < meadow * .86) {
      if (roll < meadow * .25) {
        if (planting) planting.low(x,y,z,size*.9,yaw);
        else pilotShrub(flora, x, y, z, size * .9);
      }
      return;
    }
    const wood = grove(x,z);
    const cover = MathUtils.smoothstep(-z, 0, 100);
    const tier = hash2(Math.round(x*4), Math.round(z*4));
    width *= 1 + cover * (.23 * wood - .14 * (1-tier));
    height *= 1 + cover * (.26 * tier + .18 * wood - .32);
    const mixed = (1 - MathUtils.smoothstep(slope, .22, .48)) * (.32 + .62 * wood);
    if (roll < mixed) {
      if (planting) return planting.place(flora,0,x,y-.4,z,yaw,width,height*1.57+.4);
      return araucaria(flora, x, y, z, width, height, yaw);
    }
    const pine = roll < mixed + .24;
    const sapling = verge?.(x,z,'sapling');
    if (sapling) {
      const scale = .75 + sapling.size * .55;
      if (planting) return planting.place(flora,pine ? 1 : 2,sapling.x,sapling.y,sapling.z,yaw,
        (pine ? 3.6 : 4.4)*scale,(pine ? 5.8 : 4.8)*scale);
      return pilotTree(flora, pine ? PINE : FICUS, sapling.x, sapling.y, sapling.z,
        scale, (pine ? 3.6 : 4.4) * scale, 3.9 * scale, yaw, x, z);
    }
    if (planting) return planting.place(flora,pine ? 1 : 2,x,y,z,yaw,pine ? width*.85 : width,
      (pine ? 3.78 : 3.24)*size + height*(pine ? 1.03 : .81));
    pilotTree(flora, pine ? PINE : FICUS, x, y, z, (pine ? 2.8 : 2.4) * size,
      pine ? width * .85 : width, height, yaw);
  };
}
