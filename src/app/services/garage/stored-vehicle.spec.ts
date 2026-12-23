import { VEHICLE_SPECS } from '../../models/constants';
import { applyPartMods } from '../../models/part';
import { ORGANIC_LATERAL_G } from '../../models/organic-vehicle-balance';
import { aplicarPontosPf, emptyUpgradeLevels, ganhoPf, mesclarBuilds, newStoredVehicle, type SpecEditavel } from './stored-vehicle';

describe('ganhoPf', () => {
  it('weights exponential and linear gains equally through the last PF', () => {
    expect(ganhoPf(0)).toBe(0);
    expect(ganhoPf(1, 0.28)).toBeCloseTo(0.0110588461, 8);
    expect(ganhoPf(10)).toBeCloseTo(0.0549775955, 8);
    expect(ganhoPf(20)).toBeCloseTo(0.0864855439, 8);
    expect(ganhoPf(30)).toBeCloseTo(0.1065041223, 8);
    expect(ganhoPf(60)).toBeCloseTo(0.1428314796, 8);
    for (let n = 1; n <= 100; n++) expect(ganhoPf(n)).toBeGreaterThan(ganhoPf(n - 1));
    expect(ganhoPf(100)).toBe(0.18);
    expect(ganhoPf(101)).toBe(0.18);
  });
});

describe('aplicarPontosPf', () => {
  const base = { mass: 1000, accel: 10, brake: 20, maxSpeed: 50, grip: 1, maxLateralG: 1, hp: 200 } as SpecEditavel;

  it('preserves fractional body strength through the last PF with parts installed', () => {
    const strength = (hp: number) => {
      const spec = { ...VEHICLE_SPECS.bavarian };
      aplicarPontosPf(spec, { ...emptyUpgradeLevels(), hp }, 'bavarian');
      applyPartMods(spec, [{ hp: 8 }]);
      return spec.hp;
    };
    expect(strength(100)).toBeGreaterThan(strength(99));
    expect(strength(100)).toBeCloseTo(VEHICLE_SPECS.bavarian.hp * 1.25 * 1.08, 8);
  });

  const controlGains = [
    [0, 0], [1, 0.010552373897], [5, 0.041582076387], [20, 0.087118540362], [1000, 0.12],
  ] as const;
  for (const type of Object.keys(ORGANIC_LATERAL_G) as (keyof typeof ORGANIC_LATERAL_G)[]) {
    it(`preserves the PF ceiling and applies the correct factory gains for ${type}`, () => {
      const police = ['swat', 'interceptor', 'interceptor-c5'].includes(type);
      for (const [n, controlGain] of controlGains) {
        const spec = { ...base };
        aplicarPontosPf(spec, { ...emptyUpgradeLevels(), grip: n, maxLateralG: n, accel: n * 2, brake: n * 2 }, type);
        const progress = ganhoPf(n * 2, 1);
        const longitudinal = police ? 1 : 1.15;
        const control = (police ? 1 : 1.2) * (1 + controlGain);
        expect(spec.grip / base.grip).toBeCloseTo(control, 10);
        expect(spec.maxLateralG / base.maxLateralG).toBeCloseTo(control, 10);
        expect(spec.accel / base.accel).toBeCloseTo(longitudinal * (1 + 0.28 * progress), 10);
        expect(spec.brake / base.brake).toBeCloseTo(longitudinal * (1 + 0.26 * progress), 10);
        expect(spec.maxSpeed).toBe(base.maxSpeed);
        expect(spec.hp).toBe(base.hp);
      }
    });
  }

  it('mass points remove up to 8% and improve acceleration and braking', () => {
    const spec = { ...base };
    aplicarPontosPf(spec, { ...emptyUpgradeLevels(), mass: 100 }, 'kaido');
    const factor = 0.92;
    expect(spec.mass).toBeCloseTo(base.mass * factor, 6);
    expect(spec.accel).toBeCloseTo(base.accel * 1.15 / factor, 6);
    expect(spec.brake).toBeCloseTo(base.brake * 1.15 / factor, 6);
    expect(spec.maxSpeed).toBe(base.maxSpeed);
  });

  it('maxSpeed points scale maxSpeed', () => {
    const spec = { ...base };
    aplicarPontosPf(spec, { ...emptyUpgradeLevels(), maxSpeed: 30 }, 'kaido');
    expect(spec.maxSpeed).toBeCloseTo(base.maxSpeed * (1 + ganhoPf(30)), 6);
  });

  it('keeps the 60/40 control curve when an odd point goes to grip', () => {
    const spec = { ...base };
    aplicarPontosPf(spec, { ...emptyUpgradeLevels(), grip: 1, maxLateralG: 0 }, 'kaido');
    expect(spec.grip).toBeCloseTo(base.grip * 1.2 * 1.010552373897, 9);
    expect(spec.maxLateralG).toBe(base.maxLateralG * 1.2);
  });
});

describe('mesclarBuilds', () => {
  it('keeps local builds when the response has none and updates the active one', () => {
    const antigo = {
      ...newStoredVehicle('a', 'sedan'),
      activeBuildSlot: 2,
      builds: [{ slot: 1, stats: emptyUpgradeLevels() }, { slot: 2, stats: emptyUpgradeLevels() }],
    };
    const novo = { ...newStoredVehicle('a', 'sedan'), upgrades: { ...antigo.upgrades, upgrades: { ...emptyUpgradeLevels(), hp: 1 } } };
    const r = mesclarBuilds(novo, antigo);
    expect(r.activeBuildSlot).toBe(2);
    expect(r.builds![0].stats.hp).toBe(0);
    expect(r.builds![1].stats.hp).toBe(1);
  });
});
