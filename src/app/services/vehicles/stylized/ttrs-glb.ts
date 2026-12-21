import { VEHICLE_PAINTS } from '../../../models/vehicle-paints';
import type { GlbConfig } from './kaido/glb';
import { LAMP_MAP_ZONES } from './kaido/glb-lamp-map-zones';

export const TTRS_GLB: GlbConfig = {
  url: 'assets/cars/ttrs/model.glb',
  rim: 'ten',
  rimRatio: 0.765,
  paint: true,
  shaderPaint: true,
  paintMap: 'assets/cars/ttrs/paint-mask.png',
  baseColor: 0x275cc0,
  factoryPaint: VEHICLE_PAINTS.ttrs[0],
  variants: VEHICLE_PAINTS.ttrs,
  glass: true,
  lenses: false,
  textureLamps: true,
  lampZones: {
    head: [[0.166, 0.156, 0.425, 0.074], [-0.166, 0.156, 0.425, 0.074]],
    tail: [[0.174, 0.187, -0.436, 0.075], [-0.174, 0.187, -0.436, 0.075]],
  },
  lampMapZones: LAMP_MAP_ZONES.ttrs,
  lampMaps: {
    tail: 'assets/cars/ttrs/tail-lamp-mask.png',
    reverse: 'assets/cars/ttrs/reverse-lamp-mask.png',
    blinkL: 'assets/cars/ttrs/left-lamp-mask.png',
    blinkR: 'assets/cars/ttrs/right-lamp-mask.png',
  },
};
