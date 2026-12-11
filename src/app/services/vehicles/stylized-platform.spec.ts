import { CONFIG } from '../../models/constants';
import { PAINT_FINISH, PAINT_METALNESS_MAX, PAINT_ROUGHNESS_RANGE } from './stylized/finish';
import { VehicleType } from '../../models/types';
import { wheelSlotsFor } from './factory/wheels';
import { HullShape } from './stylized/loft/hull';
import { LoftMaterials } from './stylized/loft/materials';
import { archStyle } from './stylized/loft/standard';
import { RONIN_MATERIALS } from './stylized/ronin/materials';
import { RONIN_HULL } from './stylized/ronin/shape';
import { SHOGUN_MATERIALS } from './stylized/shogun/materials';
import { SHOGUN_HULL } from './stylized/shogun/shape';
import { SEDAN_HULL } from './stylized/sedan/shape';
import { SEDAN_MATERIALS } from './stylized/sedan/materials';
import { ESPRIT_MATERIALS } from './stylized/esprit/materials';
import { ESPRIT_HULL } from './stylized/esprit/shape';

interface LoftCar {
  type: VehicleType;
  hull: HullShape;
  materials: LoftMaterials;
}

const CARS: readonly LoftCar[] = [
  { type: 'ronin', hull: RONIN_HULL, materials: RONIN_MATERIALS },
  { type: 'shogun', hull: SHOGUN_HULL, materials: SHOGUN_MATERIALS },
  { type: 'sedan', hull: SEDAN_HULL, materials: SEDAN_MATERIALS },
  { type: 'esprit', hull: ESPRIT_HULL, materials: ESPRIT_MATERIALS },
];

const inRange = (value: number, lo: number, hi: number): boolean => value >= lo - 1e-9 && value <= hi + 1e-9;

describe('loft car platform', () => {
  for (const { type, hull, materials } of CARS) {
    const spec = CONFIG.VEHICLES[type];

    it(`keeps ${type} on the factory arch style`, () => {
      const { tuck, steerMax, divisions } = hull.archStyle;
      expect(hull.archStyle).toEqual(archStyle({ tuck, steerMax, divisions }));
    });

    it(`keeps ${type} on the factory stance and proportions`, () => {
      const slot = wheelSlotsFor(type, spec)[0];
      const track = ((slot.x + slot.w * 0.12) * 2) / spec.wid;
      expect(inRange(track, 1.06, 1.09)).withContext(`track ${track}`).toBeTrue();
      expect(inRange(spec.wid / spec.len, 0.44, 0.46)).withContext('width share').toBeTrue();
      expect(inRange(hull.rockerY, 0.19, 0.22)).withContext('rockerY').toBeTrue();
      expect(inRange(hull.sectionBottom, 0.07, 0.10)).withContext('sectionBottom').toBeTrue();
    });

    it(`keeps ${type} paint on the art direction gloss ladder`, () => {
      const paint = materials.body(0x808080);
      expect(inRange(paint.roughness, PAINT_ROUGHNESS_RANGE[0], PAINT_ROUGHNESS_RANGE[1])).withContext('roughness').toBeTrue();
      expect(paint.metalness).withContext('metalness').toBeLessThanOrEqual(PAINT_METALNESS_MAX);
      expect(paint.envMapIntensity).withContext('envMapIntensity').toBe(PAINT_FINISH.envMapIntensity);
    });
  }
});
