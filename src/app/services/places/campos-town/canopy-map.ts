import * as T from 'three';
import { mulberry32 } from '../../../models/utils';
import { serraPlace, type SerraPlace } from '../../graphics/serra-place';
import { TREE_PITCHES, TREE_SPAN, TREE_VIEWS, townTreeAtlas } from './anime-tree-atlas';

/** Metres of hillside in one repeat of the map. */
export const CANOPY_TILE = 160;
const SIZE = 1024;
const SCALE = SIZE / CANOPY_TILE;
const ROW_GAP = 5.2, COLUMN_GAP = 6.6;
/** Crowns with dice under this value are the slim species of the place: larch and cedar, or palms. */
export const SLIM: Record<Exclude<SerraPlace, 'campos'>, number> = { haruna: .46, rastro: .1 };

const maps: Partial<Record<SerraPlace, T.DataTexture>> = {};
const none = new T.DataTexture(new Uint8Array(4), 1, 1);

/**
 * A closed forest seen from the opposite slope, made of the same drawn trees that stand by the road.
 * Red is the brushwork of the leaves, green how open the spot is to the sky, blue the dice of the crown,
 * alpha the side of the crown.
 */
function plant(place: Exclude<SerraPlace, 'campos'>): T.DataTexture {
  const atlas = townTreeAtlas().image as HTMLCanvasElement;
  const ink = atlas.getContext('2d')!.getImageData(0, 0, atlas.width, atlas.height).data;
  const cell = atlas.width / TREE_VIEWS, dice = mulberry32(4177);
  const data = new Uint8Array(SIZE * SIZE * 4), front = new Float32Array(SIZE * SIZE).fill(Infinity);
  for (let k = 0; k < data.length; k += 4) data.set([20, 0, 128, 128], k);
  const rows = Math.round(CANOPY_TILE / ROW_GAP), columns = Math.round(CANOPY_TILE / COLUMN_GAP);
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    const id = dice(), slim = id < SLIM[place];
    const height = (slim ? 12.5 : 10.5) * (.72 + .56 * dice()), size = height * TREE_SPAN * SCALE;
    const left = (column + .5 * (row % 2) + .8 * (dice() - .5)) / columns * SIZE - size / 2;
    const foot = (row + .9 * (dice() - .5)) / rows * SIZE;
    const view = Math.floor(dice() * TREE_VIEWS), pitch = dice() < .75 ? 2 : 1;
    const sx = view * cell, sy = ((slim ? 1 : 2) * TREE_PITCHES.length + pitch) * cell;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const from = 4 * ((sy + Math.floor((1 - (y + .5) / size) * cell)) * atlas.width + sx + Math.floor((x + .5) / size * cell));
      if (ink[from + 3] < 90) continue;
      const u = T.MathUtils.euclideanModulo(Math.round(left + x), SIZE), v = T.MathUtils.euclideanModulo(Math.round(foot + y), SIZE);
      // The crown rooted lowest under this spot stands in front of the others.
      const spot = v * SIZE + u;
      if (y >= front[spot]) continue;
      front[spot] = y;
      const bark = ink[from] - ink[from + 1] > 20;
      const open = T.MathUtils.smoothstep(y / size, .2, .74);
      data[4 * spot] = bark ? 40 : ink[from + 1];
      data[4 * spot + 1] = 255 * (bark ? .3 * open : open);
      data[4 * spot + 2] = 255 * id;
      data[4 * spot + 3] = 255 * T.MathUtils.clamp(.5 + 1.5 * ((x + .5) / size - .5), 0, 1);
    }
  }
  const map = new T.DataTexture(data, SIZE, SIZE);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return map;
}

/** The map of the mountain on screen; Campos paints its hills another way. */
export const canopyMap = {
  get value(): T.DataTexture {
    const place = serraPlace();
    return place === 'campos' ? none : maps[place] ??= plant(place);
  },
};
