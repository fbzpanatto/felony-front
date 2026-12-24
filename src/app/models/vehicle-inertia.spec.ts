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

function turn(car: Vehicle, steer: number, speed = 18): number {
  const before = car.angle;
  car.speed = speed;
  car.step(dt, { ...coast, steer }, true, 0, {});
  return car.angle - before;
}

describe('Player steering inertia', () => {
  it('softens turn-in, settles to a steady rate and delays reversal', () => {
    const car = sedan(18);
    const first = turn(car, 1);
    let steady = first;
    for (let i = 0; i < 40; i++) steady = turn(car, 1);
    expect(first).toBeLessThan(steady);
    expect(turn(car, 1)).toBeCloseTo(steady, 6);
    expect(turn(car, -1)).toBeGreaterThan(0);
  });

  it('turns by steering geometry when parking and clears rotation at rest', () => {
    const car = sedan(1);
    car.steer = CONFIG.STEER_MAX;
    const delta = turn(car, 1, 1);
    expect(delta / (dt * car.speed * Math.tan(car.steer) / car.wheelbase)).toBeCloseTo(1, 1);
    car.speed = 0;
    car.vel.set(0, 0);
    expect(turn(car, 0, 0)).toBe(0);
  });
});
