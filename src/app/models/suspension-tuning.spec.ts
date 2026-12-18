import { type AdvancedSetup, desbloqueiosDoAvancado, setupPadrao } from './car-setup';
import { suspensionTuning } from './suspension-tuning';
import { WeightTransfer } from './weight-transfer';

function tune(advanced: AdvancedSetup, suspension = 3) {
  const unlocked = desbloqueiosDoAvancado({ suspension, tire: 0, gearbox: 0, brake: 0 });
  return suspensionTuning({ ...setupPadrao(), advanced }, unlocked);
}

function transfer(advanced: AdvancedSetup, acceleration: number, ticks = 12): WeightTransfer {
  const load = new WeightTransfer();
  const tuning = tune(advanced);
  for (let i = 0; i < ticks; i++) load.step(1 / 60, acceleration, 6, 1.4, 2.6, 1.8, tuning);
  return load;
}

describe('Workshop suspension dynamics', () => {
  it('preserves stock handling when neutral or missing the required parts', () => {
    expect(tune({})).toBeUndefined();
    expect(tune({ springFront: 2, rideHeight: 2 }, 1)).toBeUndefined();
    expect(tune({ arbRear: 2, camberFront: 2 }, 2)).toBeUndefined();
    expect(tune({ springFront: 2, arbRear: 2 }, 2)).toEqual(tune({ springFront: 2 }));
  });

  it('speeds up pitch with stiffer springs without changing settled load', () => {
    const stiff = { springFront: 2, springRear: 2 };
    expect(transfer(stiff, -4).frontShift).toBeGreaterThan(transfer({}, -4).frontShift);
    expect(transfer(stiff, 4).frontShift).toBeLessThan(transfer({}, 4).frontShift);
    expect(transfer(stiff, -4, 240).frontShift).toBeCloseTo(transfer({}, -4, 240).frontShift, 7);
  });

  it('moves lateral grip away from the stiffer spring axle', () => {
    const load = transfer({}, 0);
    const front = tune({ springFront: 2 })!;
    const rear = tune({ springRear: 2 })!;
    expect(load.axleGrip(front.frontBalance)).toBeLessThan(1);
    expect(load.axleGrip(front.rearBalance)).toBeGreaterThan(1);
    expect(load.axleGrip(rear.frontBalance)).toBeGreaterThan(1);
    expect(load.axleGrip(rear.rearBalance)).toBeLessThan(1);
  });

  it('keeps front spring pitch response symmetric between braking and acceleration', () => {
    const braking = transfer({ springFront: 2 }, -4).frontShift / transfer({ springFront: 2 }, -4, 240).frontShift;
    const acceleration = transfer({ springFront: 2 }, 4).frontShift / transfer({ springFront: 2 }, 4, 240).frontShift;
    expect(braking).toBeCloseTo(acceleration, 7);
  });

  it('reduces load transfer with a lower ride height', () => {
    const low = transfer({ rideHeight: 2 }, -4);
    const high = transfer({ rideHeight: -2 }, -4);
    expect(low.frontShift).toBeLessThan(high.frontShift);
    expect(low.cornerGrip).toBeGreaterThan(high.cornerGrip);
  });

  it('applies bar balance and camber only under lateral load', () => {
    const setup = tune({ arbRear: 2, camberFront: 1 })!;
    const load = transfer({}, 0);
    expect(load.axleGrip(setup.frontBalance)).toBeGreaterThan(1);
    expect(load.axleGrip(setup.rearBalance)).toBeLessThan(1);
    expect(load.axleGrip(setup.frontBalance)).toBeGreaterThan(load.axleGrip(tune({ arbRear: 2 })!.frontBalance));
    load.reset();
    expect(load.axleGrip(setup.frontBalance)).toBe(1);
  });
});
