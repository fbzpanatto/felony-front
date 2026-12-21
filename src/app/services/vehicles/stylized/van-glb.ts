import { applyVanLogo } from './van-logo';
import { VAN_BRAND_PAINTS, VAN_PALETTE } from '../../../models/vehicle-liveries';
import { LAMP_MAP_ZONES } from './kaido/glb-lamp-map-zones';
import type { GlbConfig } from './kaido/glb';
import { WHEEL_MATERIALS } from './kaido/glb-wheel';

const rim = WHEEL_MATERIALS[1].clone();
const cap = WHEEL_MATERIALS[2].clone();
rim.color.setHex(0xc9c5c2);
cap.color.setHex(0x9c9895);

export const VAN_GLB: GlbConfig = {
  url: 'assets/cars/van/model.glb',
  lenses: false,
  rim: 'hubcap',
  rimRatio: 0.56,
  rimMaterials: [WHEEL_MATERIALS[0], rim, cap],
  paint: true,
  carFinish: true,
  shaderPaint: true,
  paintMap: 'assets/cars/van/paint-mask.png',
  baseColor: 0xe74401,
  factoryPaint: VAN_PALETTE[0],
  variants: [...VAN_PALETTE, ...VAN_BRAND_PAINTS],
  paintOverlay: applyVanLogo,
  variantSpan: 13,
  glass: true,
  textureLamps: true,
  lampMapZones: LAMP_MAP_ZONES.van,
  lampMaps: {
    head: 'assets/cars/van/head-lamp-mask.png',
    tail: 'assets/cars/van/tail-lamp-mask.png',
    blinkL: 'assets/cars/van/left-lamp-mask.png',
    blinkR: 'assets/cars/van/right-lamp-mask.png',
    reverse: 'assets/cars/van/reverse-lamp-mask.png',
  },
};
