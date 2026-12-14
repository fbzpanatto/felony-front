import { CONFIG } from '../../../models/constants';
import type { VehicleType } from '../../../models/types';
import { getStylizedRigModule } from './registry';

describe('production vehicle registry', () => {
  it('provides a rig for every vehicle accepted by the catalog', () => {
    for (const type of Object.keys(CONFIG.VEHICLES) as VehicleType[]) {
      const rig = getStylizedRigModule(type);
      expect(rig?.types).withContext(type).toContain(type);
      expect(rig?.build).withContext(type).toEqual(jasmine.any(Function));
    }
  });
});
