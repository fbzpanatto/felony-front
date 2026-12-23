import { CONFIG } from '../../models/constants';
import { ORGANIC_LATERAL_G } from '../../models/organic-vehicle-balance';
import { applyPartMods } from '../../models/part';
import { computeTrueStats } from './dyno';
import { PART_BY_ID, PART_CATALOG, partsOfSlot } from './parts-catalog';
import { aplicarPontosPf, emptyUpgradeLevels } from './stored-vehicle';

describe('Organic City cornering parts', () => {
  it('keeps the entry build below 12% extra acceleration', () => {
    const stock = CONFIG.VEHICLES.hatch;
    const spec = { ...stock };
    const ids = ['engine-cam', 'turbo-junk', 'gearbox-short', 'chassis-strip'];
    applyPartMods(spec, ids.map(id => PART_BY_ID.get(id)!.mods));
    expect(spec.accel / stock.accel).toBeCloseTo(1.09 / 0.98, 8);
    expect(spec.maxSpeed).toBeCloseTo(stock.maxSpeed, 8);
  });

  it('limits the complete track build including inertia and 100 acceleration PF', () => {
    const stock = { ...CONFIG.VEHICLES.sedan };
    aplicarPontosPf(stock, emptyUpgradeLevels(), 'sedan');
    const spec = { ...CONFIG.VEHICLES.sedan };
    aplicarPontosPf(spec, { ...emptyUpgradeLevels(), accel: 100 }, 'sedan');
    const ids = ['slick', 'engine-race', 'turbo-race', 'gearbox-seq', 'brake-endurance',
      'susp-track', 'chassis-monocoque', 'nitro-proto'];
    const mods = ids.map(id => PART_BY_ID.get(id)!.mods);
    applyPartMods(spec, mods, mods[0].grip);
    expect(spec.maxSpeed / stock.maxSpeed).toBeCloseTo(1.12, 8);
    expect(spec.accel / stock.accel).toBeCloseTo(1.25 * 1.28, 8);
    expect(spec.brake / stock.brake).toBeCloseTo(1.13 / 0.96, 8);
    expect(spec.grip / stock.grip).toBeCloseTo(1.22, 8);
    expect(spec.hp / stock.hp).toBeCloseTo(0.89, 8);
  });

  it('retains 80% of factory drift grip without changing normal grip', () => {
    const stock = CONFIG.VEHICLES.tofu86;
    const spec = { ...stock };
    applyPartMods(spec, [PART_BY_ID.get('drift')!.mods]);
    expect(spec.driftGrip).toBeCloseTo(stock.driftGrip * 0.8, 8);
    expect(spec.grip).toBe(stock.grip);
    expect(spec.maxLateralG).toBe(stock.maxLateralG);
  });

  it('matches the balanced Kaido with T4 parts, slicks and neutral setup', () => {
    const spec = { ...CONFIG.VEHICLES.kaido, maxLateralG: ORGANIC_LATERAL_G.kaido };
    aplicarPontosPf(spec, {
      ...emptyUpgradeLevels(), maxSpeed: 30, accel: 30, mass: 30, grip: 5, maxLateralG: 5,
    }, 'kaido');
    const slick = PART_BY_ID.get('slick')!.mods;
    const parts = PART_CATALOG.filter(part => part.tier === 4).map(part => part.mods);
    applyPartMods(spec, [...parts, slick], slick.grip);
    const stats = computeTrueStats(spec);
    expect(stats.trueMaxSpeed * 3.6).toBeCloseTo(200.7, 1);
    expect(stats.boostMaxSpeed * 3.6).toBeCloseTo(239.8, 1);
    expect(stats.time100).toBeCloseTo(2.80, 2);
    expect(stats.mass * 1000).toBeCloseTo(1426.7, 1);
    expect(stats.trueLateralG).toBeCloseTo(1.331, 3);
  });

  it('keeps the Kaido within the neutral setup target at 100 control PF', () => {
    const spec = { ...CONFIG.VEHICLES.kaido, maxLateralG: ORGANIC_LATERAL_G.kaido };
    aplicarPontosPf(spec, { ...emptyUpgradeLevels(), grip: 50, maxLateralG: 50 }, 'kaido');
    const ids = ['slick', 'susp-track', 'chassis-monocoque', 'brake-endurance'];
    const mods = ids.map(id => PART_BY_ID.get(id)!.mods);
    const before = spec.maxLateralG;
    applyPartMods(spec, mods, mods[0].grip);
    expect(spec.maxLateralG).toBeCloseTo(before * 1.145, 8);
    expect(spec.maxLateralG).toBeGreaterThanOrEqual(1.42);
    expect(spec.maxLateralG).toBeLessThanOrEqual(1.44);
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
