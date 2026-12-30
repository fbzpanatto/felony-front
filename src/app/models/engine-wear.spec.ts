import { DriveControls } from '../services/game/drive-controls';
import { CONFIG } from './constants';
import { enginePull, engineWear, wearRate } from './engine-wear';
import { Vehicle } from './vehicle';

const dt = CONFIG.FIXED_DT, settings = { keyboardThrottle: () => ({ linearity: 0, saturation: 100, manual: true }) };

describe('Engine life in the manual gearbox', () => {
  const before = engineWear.on;
  let car: Vehicle, controls: DriveControls;
  /** Rolls in `gear` (0 is first) at `share` of its redline speed. */
  function roll(gear: number, share: number): void {
    car = new Vehicle('player', 'bavarian', 0);
    controls = new DriveControls();
    const tx = controls.powertrain.mount(car);
    car.speed = share * tx.profile.gearRedlineSpeedsMps[gear] * car.spec.maxSpeed / CONFIG.VEHICLES.bavarian.maxSpeed;
    car.vel.set(0, car.speed);
    tx.gear = tx.manualGear = gear;
  }
  function drive(seconds: number, keys: Record<string, boolean> = {}): void {
    for (let i = 0; i < seconds / dt; i++) {
      controls.read(dt, keys, false, settings, car);
      controls.engage(dt, car);
      car.step(dt, controls.input, true, 0, {});
    }
  }
  const down = (times = 1) => { for (let i = 0; i < times; i++) { drive(.05, { KeyZ: true }); drive(.05); } };
  beforeEach(() => engineWear.on = true);
  afterEach(() => engineWear.on = before);

  it('hardly suffers from a well timed downshift and pays for an early one, which brakes harder', () => {
    roll(3, .75);
    down();
    drive(2);
    expect(car.engineLife).toBeGreaterThan(.97);
    roll(3, .98);
    const coasting = car.speed;
    drive(1);
    const coasted = coasting - car.speed;
    roll(3, .98);
    down();
    expect(controls.powertrain.mount(car).rpm).toBeGreaterThan(1.1 * controls.powertrain.mount(car).profile.redlineRpm);
    drive(.9);
    expect(coasting - car.speed).toBeGreaterThan(1.2 * coasted);
    drive(1.5);
    expect(car.engineLife).toBeLessThan(.93);
    expect(car.engineLife).toBeGreaterThan(.5);
  });

  it('breaks at once two gears too low, and the car only coasts until it is mended', () => {
    roll(4, 1);
    down(2);
    drive(.2, { KeyW: true, ShiftLeft: true });
    expect(car.engineLife).toBe(0);
    expect(controls.powertrain.broken).toBeGreaterThan(0);
    expect(controls.powertrain.mount(car).rpm).toBe(0);
    expect(controls.boosting).toBeFalse();
    const speed = car.speed;
    drive(1, { KeyW: true });
    expect(car.speed).toBeLessThan(speed);
    car.engineLife = 1;
    drive(1, { KeyW: true });
    expect(controls.powertrain.broken).toBe(0);
  });

  it('stands the limiter under power, the automatic gearbox and a gearbox that refuses', () => {
    roll(1, 1);
    drive(4, { KeyW: true });
    expect(car.engineLife).toBeGreaterThan(.99);
    roll(3, .98);
    controls.read(dt, {}, false, { keyboardThrottle: () => ({ linearity: 0, saturation: 100 }) }, car);
    controls.engage(dt, car);
    expect(controls.powertrain.wears).toBeFalse();
    engineWear.on = false;
    roll(3, .98);
    down(3);
    expect(car.engineLife).toBe(1);
    expect(controls.powertrain.mount(car).rpm).not.toBeGreaterThan(controls.powertrain.mount(car).profile.redlineRpm);
  });

  it('wears faster the higher the revs and pulls less only when half gone', () => {
    expect(wearRate(.8, 0)).toBe(0);
    expect(wearRate(1.3, 0)).toBeGreaterThan(5 * wearRate(1.1, 0));
    expect([enginePull(1), enginePull(.5), enginePull(0)]).toEqual([1, 1, 0]);
    expect(enginePull(.1)).toBeLessThan(.75);
  });
});
