import { VENTED_FIVE_MATERIAL } from './vented-five-wheel';
import type { GlbConfig } from './kaido/glb';
import { LAMP_MAP_ZONES } from './kaido/glb-lamp-map-zones';
import { FIXED_COLORS } from '../factory/vehicle-mix';

export const GOL_GLB: GlbConfig = {
  url: 'assets/cars/gol/model.glb',
  rim: 'ventedFive',
  rimRatio: 0.745,
  rimMaterials: VENTED_FIVE_MATERIAL,
  lenses: false,
  textureLamps: true,
  lampMapZones: LAMP_MAP_ZONES.gol,
  lampMaps: {
    head: 'assets/cars/gol/head-lamp-mask.png',
    tail: 'assets/cars/gol/tail-lamp-mask.png',
    reverse: 'assets/cars/gol/reverse-lamp-mask.png',
    blinkL: 'assets/cars/gol/left-lamp-mask.png',
    blinkR: 'assets/cars/gol/right-lamp-mask.png',
  },
  paint: true,
  baseColor: 0x255ac2,
  factoryPaint: FIXED_COLORS.gol![0],
  variants: FIXED_COLORS.gol,
  shaderPaint: true,
  paintMap: 'assets/cars/gol/paint-mask.png',
  glass: true,
  glassLuma: 105,
  glassZ: [-0.465, 0.28],
};
