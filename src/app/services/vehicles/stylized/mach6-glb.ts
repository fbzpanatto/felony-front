import * as THREE from 'three';
import type { GlbConfig } from './kaido/glb';
import { WHEEL_MATERIALS } from './kaido/glb-wheel';

const slick = WHEEL_MATERIALS[0].clone();
slick.map = null;
slick.color.set(0x1a1b1d);
const copper = new THREE.MeshStandardMaterial({ color: 0xb98b69, roughness: 0.36, metalness: 0.35, side: THREE.DoubleSide });

export const MACH6_GLB: GlbConfig = {
  url: 'assets/cars/mach6/model.glb',
  rim: 'drilled',
  rimRatio: 0.805,
  rimMaterials: [slick, copper, WHEEL_MATERIALS[2]],
  paint: true,
  glass: true,
  lenses: false,
  textureLamps: true,
  lampMaps: {
    head: 'assets/cars/mach6/head-lamp-mask.png',
    tail: 'assets/cars/mach6/tail-lamp-mask.png',
    reverse: 'assets/cars/mach6/reverse-lamp-mask.png',
    blinkL: 'assets/cars/mach6/left-lamp-mask.png',
    blinkR: 'assets/cars/mach6/right-lamp-mask.png',
  },
};
