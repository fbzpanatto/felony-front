import type { GlbConfig } from './kaido/glb';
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
  lampZones: {
    head: [[0.15, 0.156, 0.45, 0.075], [-0.15, 0.156, 0.45, 0.075]],
    tail: [[0.115, 0.179, -0.465, 0.032], [-0.115, 0.179, -0.465, 0.032]],
    reverse: [[0.108, 0.175, -0.475, 0.012], [-0.108, 0.175, -0.475, 0.012]],
    blinkL: [[0.186, 0.16, 0.435, 0.022, 'white'], [0.129, 0.179, -0.473, 0.015, 'red']],
    blinkR: [[-0.186, 0.16, 0.435, 0.022, 'white'], [-0.129, 0.179, -0.473, 0.015, 'red']],
  },
  paint: true,
  baseColor: 0x2265c8,
  liveries: { 0xe3e8f0: 'assets/cars/powerrage/livery.jpg' },
  glass: true,
  glassColor: 0x233d58,
};
