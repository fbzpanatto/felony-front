import { sportPaint } from './sport-paint';
import { LAMP_MAP_ZONES } from './kaido/glb-lamp-map-zones';
import type { GlbConfig } from './kaido/glb';
import { WHEEL_MATERIALS } from './kaido/glb-wheel';

const [tire, rim, backing] = WHEEL_MATERIALS;
const bronze = rim.clone();
bronze.color.setHex(0xb98c4c);

export const KANJO_GLB: GlbConfig = {
  url: 'assets/cars/kanjo/model.glb',
  lenses: false,
  rim: 'solidFive',
  rimRatio: 0.75,
  rimMaterials: [tire, bronze, backing],
  paint: true,
  glass: true,
  baseColor: 0x62b123,
  textureLamps: true,
  lampMapZones: LAMP_MAP_ZONES.kanjo,
  lampMaps: {
    head: 'assets/cars/kanjo/head-lamp-mask.png',
    tail: 'assets/cars/kanjo/tail-lamp-mask.png',
    blinkL: 'assets/cars/kanjo/left-lamp-mask.png',
    blinkR: 'assets/cars/kanjo/right-lamp-mask.png',
    reverse: 'assets/cars/kanjo/reverse-lamp-mask.png',
  },
  ...sportPaint('kanjo', true),
};
