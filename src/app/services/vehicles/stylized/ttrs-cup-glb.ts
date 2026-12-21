import type { GlbConfig } from './kaido/glb';
import { WHEEL_MATERIALS } from './kaido/glb-wheel';
import { TTRS_GLB } from './ttrs-glb';

const rim = WHEEL_MATERIALS[1].clone();
rim.color.setHex(0x676974);
rim.metalness = 0.3;

export const TTRS_CUP_GLB: GlbConfig = {
  url: 'assets/cars/ttrscup/model.glb',
  rim: 'mesh',
  rimRatio: 0.8,
  rimMaterials: [WHEEL_MATERIALS[0], rim, WHEEL_MATERIALS[2]],
  paint: true,
  glass: true,
  lenses: false,
  textureLamps: true,
  lampZones: TTRS_GLB.lampZones,
  lampMapZones: TTRS_GLB.lampMapZones,
  lampMaps: {
    reverse: 'assets/cars/ttrscup/reverse-lamp-mask.png',
    blinkL: 'assets/cars/ttrscup/left-lamp-mask.png',
    blinkR: 'assets/cars/ttrscup/right-lamp-mask.png',
  },
};
