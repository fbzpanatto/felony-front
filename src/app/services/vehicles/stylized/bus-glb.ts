import { BUS_LIVERY_COLORS } from '../../../models/vehicle-liveries';
import type { GlbConfig } from './kaido/glb';

export const BUS_GLB: GlbConfig = {
  url: 'assets/cars/bus/model.glb',
  lenses: false,
  rim: 'steel',
  rimRatio: 0.57,
  glass: true,
  paint: true,
  baseColor: 0xd6d6d8,
  neutralPaint: 0xd6d6d8,
  variants: BUS_LIVERY_COLORS,
  shaderPaint: true,
  paintMap: 'assets/cars/bus/paint-mask.png',
  textureLamps: true,
  lampMaps: {
    head: 'assets/cars/bus/head-lamp-mask.png',
    tail: 'assets/cars/bus/tail-lamp-mask.png',
    blinkL: 'assets/cars/bus/left-lamp-mask.png',
    blinkR: 'assets/cars/bus/right-lamp-mask.png',
    reverse: 'assets/cars/bus/reverse-lamp-mask.png',
  },
};
