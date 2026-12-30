import { readSlide, type TyreSlide } from './tyre-squeal';

describe('Tyre slide heard by the player', () => {
  const read = (car: { slipAngle?: number; steer?: number; drifting?: boolean; driftThrottle?: number; wheelspin?: number }, speed = 20): TyreSlide =>
    readSlide({
      spec: { drivetrain: 'rwd' } as never, slipAngle: 0, steer: 0, drifting: false, driftThrottle: 0, wheelspin: 0, rearLocked: false,
      groundSpeed: () => speed, ...car,
    }, { front: 0, rear: 0, spin: 0, speed: 0, side: 0 });

  it('lets a countersteered front roll while the rear rubs', () => {
    const drift = read({ slipAngle: .6, steer: -.6, drifting: true });
    expect(drift.front).toBeCloseTo(0);
    expect(drift.rear).toBeCloseTo(20 * Math.sin(.6));
    expect(drift.side).toBe(1);
  });

  it('hears a launch on the driven axle only', () => {
    const launch = read({ wheelspin: 1 }, 0);
    expect(launch.rear).toBeGreaterThan(5);
    expect(launch.front).toBe(0);
  });
});
