import { CONFIG } from './constants';
import { Vehicle } from './vehicle';

const dt = CONFIG.FIXED_DT;
const coast = { throttle: 0, brake: 0, handbrake: false };

function sedan(speed: number): Vehicle {
  const car = new Vehicle('player', 'sedan', 0xffffff);
  car.speed = speed;
  car.vel.set(0, speed);
  return car;
}

function turn(car: Vehicle, steer: number, steeringInertia = true, speed = 18): number {
  const before = car.angle;
  car.speed = speed;
  car.step(dt, { ...coast, steer }, true, 0, { steeringInertia });
  return car.angle - before;
}

describe('Player steering inertia', () => {
  it('softens turn-in, reaches the same steady rate and delays reversal', () => {
    const car = sedan(18);
    const direct = sedan(18);
    expect(turn(car, 1)).toBeLessThan(turn(direct, 1, false));
    for (let i = 0; i < 40; i++) {
      turn(car, 1);
      turn(direct, 1, false);
    }
    expect(turn(car, 1)).toBeCloseTo(turn(direct, 1, false), 6);
    for (let i = 0; i < 60; i++) {
      const delta = turn(car, -1);
      if (turn(direct, -1, false) < 0) {
        expect(delta).toBeGreaterThan(0);
        return;
      }
    }
    fail('Steering never reversed');
  });

  it('keeps parking response and clears rotation at rest', () => {
    const car = sedan(1);
    expect(turn(car, 1, true, 1)).toEqual(turn(sedan(1), 1, false, 1));
    car.speed = 0;
    car.vel.set(0, 0);
    expect(turn(car, 0, true, 0)).toBe(0);
  });
});
