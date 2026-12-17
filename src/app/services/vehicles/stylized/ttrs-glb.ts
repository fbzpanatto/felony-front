import { VEHICLE_PAINTS } from '../../../models/vehicle-paints';
import type { GlbConfig } from './kaido/glb';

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
    reverse: [[0.134, 0.178, -0.473, 0.013], [-0.134, 0.178, -0.473, 0.013]],
    blinkL: [[0.192, 0.156, 0.428, 0.025, 'white'], [0.193, 0.19, -0.45, 0.023, 'red']],
    blinkR: [[-0.192, 0.156, 0.428, 0.025, 'white'], [-0.193, 0.19, -0.45, 0.023, 'red']],
  },
};
