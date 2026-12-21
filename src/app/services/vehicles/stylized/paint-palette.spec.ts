import { VAN_BRAND_PAINTS } from '../../../models/vehicle-liveries';
import { hasSpecialPaint, SPECIAL_PAINTS, VEHICLE_PAINTS } from '../../../models/vehicle-paints';
import { CARDEX_CATALOG } from '../../garage/cardex-catalog';
import { FIXED_COLORS } from '../factory/vehicle-mix';
import { BUS_GLB } from './bus-glb';
import { DELTA_GLB } from './delta-glb';
import { KANJO_GLB } from './kanjo-glb';
import { GOL_GLB } from './gol-glb';
import {
  KAIDO_GLB, SHOGUN_GLB, ESCORT_GLB, ESPRIT_GLB, KANSAINX_GLB,
  BAVARIAN_GLB, CHARGER_GLB, COUNTACH_GLB, FUOCO_GLB, GlbConfig, HATCH_GLB, PICKUP_GLB, SEDAN_GLB, TOFU_GLB,
} from './kaido/glb';
import { MOTO_GLB, SUPERBIKE_GLB } from './moto/glb';
import { TTRS_GLB } from './ttrs-glb';
import { VAN_GLB } from './van-glb';

type PaintType = keyof typeof VEHICLE_PAINTS;

const configs: Record<PaintType, GlbConfig> = {
  kaido: KAIDO_GLB, shogun: SHOGUN_GLB, escort: ESCORT_GLB, esprit: ESPRIT_GLB,
  delta: DELTA_GLB, kanjo: KANJO_GLB, kansainx: KANSAINX_GLB, bavarian: BAVARIAN_GLB,
  sedan: SEDAN_GLB, hatch: HATCH_GLB, pickup: PICKUP_GLB, charger69: CHARGER_GLB,
  fuoco: FUOCO_GLB, countach: COUNTACH_GLB, tofu86: TOFU_GLB, gol: GOL_GLB,
  ttrs: TTRS_GLB, moto: MOTO_GLB, superbike: SUPERBIKE_GLB, bus: BUS_GLB, van: VAN_GLB,
};

describe('GLB paint palettes', () => {
  for (const type of Object.keys(configs) as PaintType[]) {
    it(`uses the factory palette and a baked 1K mask for ${type}`, async () => {
      const config = configs[type];
      const palette = VEHICLE_PAINTS[type];
      expect(FIXED_COLORS[type]).toBe(palette);
      if (type === 'van') expect(config.variants).toEqual([...palette, ...VAN_BRAND_PAINTS]);
      else expect(config.variants).toBe(palette);
      expect(config.factoryPaint).toBe(palette[0]);
      expect(CARDEX_CATALOG.find(entry => entry.id === type)?.livery)
        .toBe(hasSpecialPaint(type) ? SPECIAL_PAINTS[type] : palette[0]);
      expect(config.shaderPaint).toBeTrue();
      expect(config.paintMap).toBe(config.url.replace('model.glb', 'paint-mask.png'));
      const mask = new Image();
      mask.src = config.paintMap!;
      await mask.decode();
      expect([mask.naturalWidth, mask.naturalHeight]).toEqual([1024, 1024]);
    });
  }
});
