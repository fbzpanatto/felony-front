import { PART_BY_ID } from '../services/garage/parts-catalog';
import { CONFIG } from './constants';
import { applyPartMods } from './part';
import { driftCharacter } from './vehicle';
import { SETUP_EFEITO_POR_CLIQUE } from './car-setup';

describe('tuning effects', () => {
  const base = () => ({ ...CONFIG.VEHICLES.hatch });

  it('lighter chassis accelerates and brakes better by inertia', () => {
    const s = base();
    applyPartMods(s, [{ mass: -14 }]);
    expect(s.accel).toBeCloseTo(base().accel / 0.86, 5);
    expect(s.brake).toBeCloseTo(base().brake / 0.86, 5);
  });

  it('part grip shows up as lateral G', () => {
    const s = base();
    applyPartMods(s, [{ grip: 20 }]);
    expect(s.maxLateralG).toBeCloseTo(base().maxLateralG * 1.1, 5);
  });

  it('counts slick cornering once alongside suspension grip', () => {
    const s = base();
    const slick = PART_BY_ID.get('slick')!.mods;
    const suspension = PART_BY_ID.get('susp-coil')!.mods;
    applyPartMods(s, [slick, suspension], slick.grip);
    expect(s.maxLateralG).toBeCloseTo(base().maxLateralG * 1.15, 5);
    expect(s.grip).toBeCloseTo(base().grip * 1.34, 5);
    expect(s.driftGrip).toBeCloseTo(base().driftGrip * 1.30, 5);
  });

  it('drift tire loosens the rear and widens the spin margin; slick holds it', () => {
    const stock = driftCharacter(2, 2);
    const drift = driftCharacter(1.2, 2);
    const slick = driftCharacter(2.9, 2);
    expect(stock.spinSlip).toBe(CONFIG.DRIFT_SPIN_SLIP);
    expect(drift.spinSlip).toBeGreaterThan(stock.spinSlip);
    expect(drift.angle).toBeGreaterThan(1);
    expect(slick.kick).toBeLessThan(1);
    expect(slick.spinSlip).toBe(stock.spinSlip);
  });

  it('setup curva toward drift lowers drift grip', () => {
    expect(SETUP_EFEITO_POR_CLIQUE.curva.driftGrip).toBeLessThan(0);
  });
});
