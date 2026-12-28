import { Color, MathUtils } from 'three';
import { hash2 } from '../../../models/utils';
import type { RoadTree } from '../real-road/road-landscape';
import type { GroundCover } from './forest-planting';
import type { TreeRule } from './mountain-forest';
import { grove } from './town-habitat';

const chance = (x: number, z: number) => hash2(Math.round(x * 21), Math.round(z * 31));
const dye = (r: number, g: number, b: number, light: number) => new Color(r, g, b).multiplyScalar(light);

/** Cedar plantations in dark blocks, larch turning gold, and maples from crimson to amber around them. */
export const harunaForest: TreeRule = (plants, origin = { x: 0, y: 0, z: 0 }) => (_, x, y, z, size, _width, height, yaw, roll) => {
  const wood = grove(x - origin.x, z - origin.z), hue = chance(x, z), light = .82 + .36 * chance(z, x);
  const conifer = roll < .2 + .5 * MathUtils.smoothstep(wood, .45, .8);
  if (conifer) {
    const larch = chance(x + 57, z) > .35 + .5 * wood;
    const tone = larch ? dye(2.3, 1.32 + .3 * hue, .22, light) : dye(.42, .92 + .16 * hue, .62, .84 * light);
    return plants.treeAt(1, x, y, z, yaw, 5.1 * size + height * 1.35, tone);
  }
  // Neighbours turn together: the slow field picks the colour, the dice only shifts it.
  const turn = MathUtils.clamp(.5 + .42 * Math.sin(x / 37 + z / 61) + .3 * (hue - .5), 0, 1);
  plants.treeAt(2, x, y, z, yaw, 2.6 * size + height * .74,
    dye(MathUtils.lerp(3, 2.65, turn), .3 + 1.15 * turn ** 1.4, .2, light));
};

/** Closed Atlantic forest with palms and purple tibouchina; araucaria only on the plateau rim. */
export const rastroForest: TreeRule = (plants, origin = { x: 0, y: 0, z: 0 }) => (_, x, y, z, size, _width, height, yaw, roll) => {
  const wood = grove(x - origin.x, z - origin.z), hue = chance(x, z), light = .8 + .36 * chance(z, x);
  const rim = MathUtils.smoothstep(y - origin.y, -230, -40);
  if (roll < rim * (.16 + .3 * wood)) return plants.treeAt(0, x, y - .4, z, yaw, height * 1.62 + .4, dye(.6, 1, .72, light));
  const palm = chance(x + 57, z);
  if (palm < .2 - .1 * rim) return plants.treeAt(1, x, y - .2, z, yaw, 4.6 * size + height * 1.02, dye(.5, 1.12, .42, light));
  if (palm > .93 - .1 * wood) return plants.treeAt(2, x, y, z, yaw, 2.5 * size + height * .74, dye(1.75, .46, 2.35, light));
  const pale = hue > .9;
  plants.treeAt(2, x, y - .3, z, yaw, 3.5 * size + height * (1.02 + .3 * hue),
    pale ? dye(.66, 1.34, .4, light) : dye(.26 + .24 * hue, .98 + .16 * hue, .5 + .16 * wood, light));
};

/** Pampas plumes, crimson dodan shrubs and dark andesite. */
export const harunaCover: GroundCover = (plant, x, z) => {
  const roll = chance(x + 17, z - 13), light = .74 + .42 * chance(z + 61, x);
  if (roll < .2) {
    plant.model = chance(z + 37, x) < .5 ? 3 : 5;
    plant.tone.setRGB(.62, .6, .63);
  } else if (roll < .55) {
    plant.tone.setRGB(2.7, .27 + .5 * chance(x, z + 97), .2);
  } else {
    plant.model = 6;
    plant.tone.setRGB(1.5, 1.16, .62);
  }
  plant.tone.multiplyScalar(light);
};

/** Wet ferns, broad shrubs and black basalt blocks. */
export const rastroCover: GroundCover = (plant, x, z) => {
  const roll = chance(x + 17, z - 13), light = .74 + .42 * chance(z + 61, x);
  if (roll < .24) {
    plant.model = chance(z + 37, x) < .5 ? 3 : 5;
    plant.tone.setRGB(.36, .4, .47);
  } else if (roll < .72) {
    plant.model = 4;
    plant.tone.setRGB(.46, .74, .66);
  } else {
    plant.tone.setRGB(.27, .72, .42);
  }
  plant.tone.multiplyScalar(light);
};
