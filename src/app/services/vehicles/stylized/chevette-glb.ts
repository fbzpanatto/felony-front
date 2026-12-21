import { VENTED_FIVE_MATERIAL } from './vented-five-wheel';
import type { GlbConfig } from './kaido/glb';

export const CHEVETTE_GLB: GlbConfig = {
  url: 'assets/cars/chevette/model.glb',
  rim: 'chevette',
  rimMaterials: VENTED_FIVE_MATERIAL,
  rimRatio: 0.64,
  paint: true,
  glass: true,
  glassLuma: 105,
  glassZ: [-0.34, 0.21],
  lenses: false,
  textureLamps: true,
  lampMaps: {
    head: 'assets/cars/chevette/head-lamp-mask.png',
    tail: 'assets/cars/chevette/tail-lamp-mask.png',
    blinkL: 'assets/cars/chevette/left-lamp-mask.png',
    blinkR: 'assets/cars/chevette/right-lamp-mask.png',
    reverse: 'assets/cars/chevette/reverse-lamp-mask.png',
  },
};
