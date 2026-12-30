import { playerBrake } from '../../models/player-brake';
import { HandbrakeLatch } from './handbrake-latch';

const dt = 1 / 60;

describe('Handbrake lever', () => {
  let before: boolean, lever: HandbrakeLatch;
  const car = { speed: 0 };
  const press = (seconds: number, pressed: boolean, throttle = 0) => {
    let pulled = false;
    for (let t = 0; t < seconds; t += dt) pulled = lever.step(dt, pressed, throttle, car);
    return pulled;
  };
  beforeEach(() => {
    before = playerBrake.locks;
    playerBrake.locks = true;
    car.speed = 0;
    lever = new HandbrakeLatch();
  });
  afterEach(() => playerBrake.locks = before);

  it('stays on after a hold on a stopped car, throttle or not, until the next press', () => {
    expect(press(1, true)).toBeTrue();
    expect(press(2, false)).toBeTrue();
    expect(press(2, false, 1)).toBeTrue();
    expect(press(1, true)).toBeTrue();
    expect(press(.1, false)).toBeFalse();
    expect(press(1, true)).toBeTrue();
    expect(press(.1, false)).toBeTrue();
  });

  it('lets go with the key after a tap, a slide or a wait on the throttle', () => {
    press(.2, true);
    expect(press(.1, false)).toBeFalse();
    press(1, true, 1);
    expect(press(.1, false)).toBeFalse();
    car.speed = 15;
    press(1, true);
    expect(press(.1, false)).toBeFalse();
  });

  it('starts free in another car and stays a plain key without the lock', () => {
    press(1, true);
    expect(lever.step(dt, false, 0, { speed: 0 })).toBeFalse();
    playerBrake.locks = false;
    press(1, true);
    expect(press(.1, false)).toBeFalse();
  });
});
