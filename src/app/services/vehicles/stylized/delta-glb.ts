import { sportPaint } from './sport-paint';
import type { GlbConfig } from './kaido/glb';
import { LAMP_MAP_ZONES } from './kaido/glb-lamp-map-zones';
import { WHEEL_MATERIALS } from './kaido/glb-wheel';

const rallyRim = WHEEL_MATERIALS[1].clone();
rallyRim.color.setHex(0xf6f5f0);

export const DELTA_GLB: GlbConfig = {
  url: 'assets/cars/delta/model.glb',
  rim: 'rally',
  rimRatio: 0.7,
  rimMaterials: [WHEEL_MATERIALS[0], rallyRim, WHEEL_MATERIALS[2]],
  lenses: false,
  textureLamps: true,
  lampZones: {
    head: [[0.159, 0.172, 0.458, 0.062], [-0.159, 0.172, 0.458, 0.062]],
  },
  lampMapZones: LAMP_MAP_ZONES.delta,
  lampMaps: {
    tail: 'assets/cars/delta/tail-lamp-mask.png',
    reverse: 'assets/cars/delta/reverse-lamp-mask.png',
    blinkL: 'assets/cars/delta/left-lamp-mask.png',
    blinkR: 'assets/cars/delta/right-lamp-mask.png',
  },
  paint: true,
  baseColor: 0x21508f,
  liveries: { 0x21508f: 'assets/cars/delta/livery.jpg' },
  glass: true,
  glassLuma: 90,
  glassZ: [-0.38, 0.23],
  glassRegion: (x, y, z) => y > 0.25 && y < 0.38 && Math.abs(x) < 0.24 - 0.27 * y
    && Math.abs(z - (1.38 * y - 0.818)) < 0.018,
  ...sportPaint('delta'),
};
