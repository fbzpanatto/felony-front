import type { GlbConfig } from './kaido/glb';
import { WHEEL_MATERIALS } from './kaido/glb-wheel';

const tire = WHEEL_MATERIALS[0].clone();
tire.color.set(0x1e90ff);

export const DEORA_GLB: GlbConfig = {
  url: 'assets/cars/deora/model.glb',
  rim: 'solidFive',
  rimRatio: 0.77,
  rimMaterials: [tire, WHEEL_MATERIALS[1], WHEEL_MATERIALS[2]],
  paint: true,
  glass: true,
  lenses: false,
  textureLamps: true,
  lampMaps: {
    head: 'assets/cars/deora/head-lamp-mask.png',
    tail: 'assets/cars/deora/tail-lamp-mask.png',
    reverse: 'assets/cars/deora/reverse-lamp-mask.png',
    blinkL: 'assets/cars/deora/left-lamp-mask.png',
    blinkR: 'assets/cars/deora/right-lamp-mask.png',
  },
};
