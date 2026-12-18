import { VENTED_FIVE_MATERIAL } from './vented-five-wheel';
import type { GlbConfig } from './kaido/glb';
import { FIXED_COLORS } from '../factory/vehicle-mix';

export const GOL_GLB: GlbConfig = {
  url: 'assets/cars/gol/model.glb',
  rim: 'ventedFive',
  rimRatio: 0.745,
  rimMaterials: VENTED_FIVE_MATERIAL,
  lenses: false,
  textureLamps: true,
  lampZones: {
    head: [
      [0.138, 0.18, 0.472, 0.064], [-0.138, 0.18, 0.472, 0.064],
      [0.172, 0.119, 0.493, 0.025], [-0.172, 0.119, 0.493, 0.025],
    ],
    tail: [[0.165, 0.178, -0.475, 0.051], [-0.165, 0.178, -0.475, 0.051]],
    reverse: [[0.101, 0.178, -0.480, 0.022], [-0.101, 0.178, -0.480, 0.022]],
    blinkL: [[0.205, 0.182, 0.457, 0.040], [0.228, 0.178, -0.434, 0.034, 'red']],
    blinkR: [[-0.205, 0.182, 0.457, 0.040], [-0.228, 0.178, -0.434, 0.034, 'red']],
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
