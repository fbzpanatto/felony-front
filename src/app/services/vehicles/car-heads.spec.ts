import { CONFIG } from '../../models/constants';
import type { VehicleType } from '../../models/types';
import { beamSpread, CAR_HEADS } from './car-heads';

describe('Headlamps of each vehicle', () => {
  it('sit on the front of the body, inside its outline', () => {
    for (const type of Object.keys(CAR_HEADS) as VehicleType[]) {
      const { x, y, z, w, h } = CAR_HEADS[type], { len, wid, hgt } = CONFIG.VEHICLES[type];
      expect(x + w).withContext(type).toBeLessThan(wid / 2 + .06);
      expect(y + h).withContext(type).toBeLessThan(hgt);
      expect(y - h).withContext(type).toBeGreaterThan(.3);
      expect(z).withContext(type).toBeLessThan(len / 2 + .01);
      expect(z).withContext(type).toBeGreaterThan(len * .3);
    }
  });

  it('throw a tight pool from a round lens and a broad sheet from a slim one', () => {
    expect(beamSpread(CAR_HEADS.bavarian)).toBe(1);
    expect(beamSpread(CAR_HEADS.chevette)).toBeLessThan(.85);
    expect(beamSpread(CAR_HEADS.esprit)).toBeGreaterThan(1.1);
  });
});
