import { WheelTurn, shownTurn, wheelShow } from './wheel-turn';
import type { Drivetrain } from './types';

describe('Wheels on screen', () => {
  beforeEach(() => Object.assign(wheelShow, { on: true, spin: 1, blur: 1 }));
  afterEach(() => Object.assign(wheelShow, { on: false, spin: 0, blur: 0 }));

  const slide = (drivetrain: Drivetrain, more = {}) => {
    const wheels = new WheelTurn();
    const car = { spec: { drivetrain }, drifting: true, slipAngle: .6, steer: -.5, speed: 22, driftThrottle: 1, wheelspin: 0, groundSpeed: () => 22, ...more };
    for (let i = 0; i < 60; i++) wheels.step(car as never, .38, 5, 1 / 60);
    return wheels;
  };

  it('lets only the driven axle run away in a slide', () => {
    const rear = slide('rwd'), front = slide('fwd'), both = slide('awd');
    expect(rear.rear).toBeGreaterThan(1.4 * rear.front);
    expect(front.front).toBeGreaterThan(1.4 * front.rear);
    expect(both.front).toBeGreaterThan(1.4 * rear.front);
    expect(both.rear).toBeCloseTo(rear.rear, 5);
  });

  it('keeps the runaway believable: a shallow slide barely shows it, and no slide doubles the road speed', () => {
    const road = 22 / .38;
    expect(slide('rwd', { slipAngle: .15 }).rear).toBeLessThan(1.15 * road);
    expect(slide('rwd').rear).toBeLessThan(1.9 * road);
  });

  it('rolls every wheel with the road while the tyres hold', () => {
    const grip = slide('rwd', { drifting: false, slipAngle: 0, steer: 0 });
    expect(grip.rear).toBeCloseTo(22 / .38, 5);
    expect(grip.front).toBeCloseTo(22 / .38, 5);
  });

  it('spins less without throttle and with a lower slider', () => {
    const full = slide('rwd').rear;
    expect(slide('rwd', { driftThrottle: 0 }).rear).toBeLessThan(.7 * full);
    wheelShow.spin = 0;
    expect(slide('rwd').rear).toBeCloseTo(22 * Math.cos(.6) / .38, 5);
  });

  it('never seems to turn backwards or slower when it spins faster', () => {
    for (const spokes of [3, 5, 8, 10]) {
      let last = 0;
      for (let real = .01; real < 6; real += .01) {
        const shown = shownTurn(real, spokes);
        expect(shown).toBeGreaterThanOrEqual(last);
        expect(shown).toBeLessThan(Math.PI / spokes);
        last = shown;
      }
    }
    expect(shownTurn(.05, 5)).toBe(.05);
    expect(shownTurn(-2, 5)).toBe(-shownTurn(2, 5));
  });
});
