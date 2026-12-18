import { CONFIG } from '../../models/constants';
import { ORGANIC_LATERAL_G } from '../../models/organic-vehicle-balance';
import { applyPartMods } from '../../models/part';
import { PART_BY_ID, partsOfSlot } from './parts-catalog';
import { aplicarPontosPf, emptyUpgradeLevels } from './stored-vehicle';

describe('Organic City cornering parts', () => {
  it('retains 80% of factory drift grip without changing normal grip', () => {
    const stock = CONFIG.VEHICLES.tofu86;
    const spec = { ...stock };
    applyPartMods(spec, [PART_BY_ID.get('drift')!.mods]);
    expect(spec.driftGrip).toBeCloseTo(stock.driftGrip * 0.8, 8);
    expect(spec.grip).toBe(stock.grip);
    expect(spec.maxLateralG).toBe(stock.maxLateralG);
  });

  it('keeps the Kaido within the neutral setup target at 100 control PF', () => {
    const spec = { ...CONFIG.VEHICLES.kaido, maxLateralG: ORGANIC_LATERAL_G.kaido };
    aplicarPontosPf(spec, { ...emptyUpgradeLevels(), grip: 50, maxLateralG: 50 }, 'kaido');
    const ids = ['slick', 'susp-track', 'chassis-monocoque', 'brake-endurance'];
    const mods = ids.map(id => PART_BY_ID.get(id)!.mods);
    const before = spec.maxLateralG;
    applyPartMods(spec, mods, mods[0].grip);
    expect(spec.maxLateralG).toBeCloseTo(before * 1.28, 8);
    expect(spec.maxLateralG).toBeGreaterThanOrEqual(1.65);
    expect(spec.maxLateralG).toBeLessThanOrEqual(1.8);
  });

  it('keeps braking independent of cornering at every tier', () => {
    for (const brake of partsOfSlot('brake')) {
      const spec = { ...CONFIG.VEHICLES.kaido };
      applyPartMods(spec, [brake.mods]);
      expect(spec.maxLateralG).toBe(CONFIG.VEHICLES.kaido.maxLateralG);
      expect(spec.brake).toBeGreaterThan(CONFIG.VEHICLES.kaido.brake);
    }
  });
});
