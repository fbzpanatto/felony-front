import type { GlbConfig } from './kaido/glb';
import { LAMP_MAP_ZONES } from './kaido/glb-lamp-map-zones';
import { WHEEL_MATERIALS } from './kaido/glb-wheel';

const rim = WHEEL_MATERIALS[1].clone();
rim.vertexColors = true;

export const POWERRAGE_GLB: GlbConfig = {
  url: 'assets/cars/powerrage/model.glb',
  rim: 'solidFive',
  rimLipColor: 0x168cff,
  rimMaterials: [WHEEL_MATERIALS[0], rim, WHEEL_MATERIALS[2]],
  rimRatio: 0.76,
  lenses: false,
  textureLamps: true,
  lampMapZones: LAMP_MAP_ZONES.powerrage,
  lampMaps: {
    head: 'assets/cars/powerrage/head-lamp-mask.png',
    tail: 'assets/cars/powerrage/tail-lamp-mask.png',
    reverse: 'assets/cars/powerrage/reverse-lamp-mask.png',
    blinkL: 'assets/cars/powerrage/left-lamp-mask.png',
    blinkR: 'assets/cars/powerrage/right-lamp-mask.png',
  },
  paint: true,
  baseColor: 0x2265c8,
  liveries: { 0xe3e8f0: 'assets/cars/powerrage/livery.jpg' },
  glass: true,
  glassColor: 0x233d58,
};
