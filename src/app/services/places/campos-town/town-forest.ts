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

export function townForest(tile: TownTile, altitudeOffset: number, blend?: SummitBlend) {
  const cols = W / 10 + 1;
  return (flora: Flora, x: number, y: number, z: number, size: number, width: number, height: number, yaw: number, roll: number) => {
    const weight = blend?.weight(x,z) ?? 0;
    if (weight && hash2(Math.round(x * 10), Math.round(z * 10)) < weight) {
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
      if (roll < meadow * .25) pilotShrub(flora, x, y, z, size * .9);
      return;
    }
    const grove = .5 + .28 * Math.sin(x / 73 + z / 107) + .22 * Math.cos(x / 59 - z / 81);
    const mixed = (1 - MathUtils.smoothstep(slope, .22, .48)) * (.32 + .62 * grove);
    if (roll < mixed) return araucaria(flora, x, y, z, width, height, yaw);
    const pine = roll < mixed + .24;
    pilotTree(flora, pine ? PINE : FICUS, x, y, z, (pine ? 2.8 : 2.4) * size,
      pine ? width * .85 : width, height, yaw);
  };
}
