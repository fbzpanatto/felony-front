import { ORGANIC_LATERAL_G } from '../../models/organic-vehicle-balance';
import { aplicarPontosPf, emptyUpgradeLevels, ganhoPf, mesclarBuilds, newStoredVehicle, pontosMovidos, type SpecEditavel } from './stored-vehicle';

describe('ganhoPf', () => {
  it('follows the saturating curve', () => {
    expect(ganhoPf(0)).toBe(0);
    expect(ganhoPf(10)).toBeCloseTo(0.28270, 4);
    expect(ganhoPf(30)).toBeCloseTo(0.45896, 4);
    expect(ganhoPf(100)).toBeCloseTo(0.49988, 4);
  });
});

describe('aplicarPontosPf', () => {
  const base = { mass: 1000, accel: 10, brake: 20, maxSpeed: 50, grip: 1, maxLateralG: 1, hp: 200 } as SpecEditavel;

  for (const type of Object.keys(ORGANIC_LATERAL_G) as (keyof typeof ORGANIC_LATERAL_G)[]) {
    it(`preserves the PF ceiling and applies the correct factory gains for ${type}`, () => {
      const police = ['swat', 'interceptor', 'interceptor-c5'].includes(type);
      for (const n of [0, 1, 5, 20, 1000]) {
        const spec = { ...base };
        aplicarPontosPf(spec, { ...emptyUpgradeLevels(), grip: n, maxLateralG: n, accel: n * 2, brake: n * 2 }, type);
        const remaining = Math.exp(-n / 6);
        for (const key of ['grip', 'maxLateralG', 'accel', 'brake'] as const) {
          const range = police ? 0.5 : key === 'grip' || key === 'maxLateralG' ? 0.4 : 0.45;
          expect(spec[key] / base[key]).toBeCloseTo(1.5 - range * remaining, 10);
        }
        expect(spec.maxSpeed).toBe(base.maxSpeed);
        expect(spec.hp).toBe(base.hp);
      }
    });
  }

  it('mass points remove up to 15% and improve acceleration and braking', () => {
    const spec = { ...base };
    aplicarPontosPf(spec, { ...emptyUpgradeLevels(), mass: 100 }, 'kaido');
    const factor = 1 - 0.15 * (1 - Math.exp(-100 / 12));
    expect(spec.mass).toBeCloseTo(base.mass * factor, 6);
    expect(spec.accel).toBeCloseTo(base.accel * 1.05 / factor, 6);
    expect(spec.brake).toBeCloseTo(base.brake * 1.05 / factor, 6);
    expect(spec.maxSpeed).toBe(base.maxSpeed);
  });

  it('maxSpeed points scale maxSpeed', () => {
    const spec = { ...base };
    aplicarPontosPf(spec, { ...emptyUpgradeLevels(), maxSpeed: 30 }, 'kaido');
    expect(spec.maxSpeed).toBeCloseTo(base.maxSpeed * (1 + ganhoPf(30)), 6);
  });

  it('each CONTROLE level uses two PF over the remaining range', () => {
    const spec = { ...base };
    aplicarPontosPf(spec, { ...emptyUpgradeLevels(), grip: 5, maxLateralG: 5 }, 'kaido');
    expect(spec.grip).toBeCloseTo(base.grip * (1.1 + ganhoPf(10, 12, 0.4)), 9);
    expect(spec.maxLateralG).toBeCloseTo(base.maxLateralG * (1.1 + ganhoPf(10, 12, 0.4)), 9);
  });
});

describe('pontosMovidos', () => {
  it('counts only decreases; adding free points costs nothing', () => {
    const atual = { ...emptyUpgradeLevels(), grip: 5, hp: 4 };
    expect(pontosMovidos(atual, { ...atual, mass: 3 })).toBe(0);
    expect(pontosMovidos(atual, { ...emptyUpgradeLevels(), grip: 2, mass: 9 })).toBe(7);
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
