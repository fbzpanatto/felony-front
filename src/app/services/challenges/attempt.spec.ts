import './mountain/campos-fixture';
import { Vehicle } from '../../models/vehicle';
import { Attempt } from './attempt';
import { Course, stars } from './course';
import { camposChallenge as course } from './mountain/campos-route';

describe('Mountain drift', () => {
  const route: Course = { ...course, start: [0, 0], gates: [[0, 100]], gateWidths: [3], length: 100 };

  it('pays speed once per second and never rewards retracing the same stretch', () => {
    const test = new Attempt(route);
    const car = new Vehicle('player', 'bavarian', 0);
    car.vel.set(0, 25);
    for (const z of [25, 10, 25, 50]) {
      car.pos.y = z;
      test.tick(1, car);
      expect(test.points).toBe(z === 50 ? 7 : 3);
    }
  });

  it('lets the driver recover after being pushed behind a previous gate', () => {
    const test = new Attempt({ ...route, gates: [[0, 50], [0, 100]], gateWidths: [3, 3] });
    const car = new Vehicle('player', 'bavarian', 0);
    car.vel.set(0, 25);
    for (const z of [50, 70, 35, 50, 70]) {
      car.pos.y = z;
      test.tick(1, car);
    }
    expect(test.gate).toBe(1);
    expect(test.points).toBe(7);
    car.pos.y = 100;
    test.tick(1, car);
    expect(test.result?.reason).toBe('');
  });

  it('checks the actual crossing point even if the car steers back inside in the same tick', () => {
    const test = new Attempt(route);
    const car = new Vehicle('player', 'bavarian', 0);
    car.pos.set(3.5, 99.9);
    test.tick(0.016, car);
    expect(test.result).toBeNull();
    car.pos.set(2.9, 100.5);
    test.tick(0.016, car);
    expect(test.result?.reason).toBe('Você perdeu o portal.');
    expect(test.gate).toBe(0);
  });

  it('adds a valid final drift to speed, losing the drift on spin', () => {
    for (const spin of [0, 1]) {
      const test = new Attempt(route);
      const car = new Vehicle('player', 'bavarian', 0);
      car.vel.set(0, 30);
      car.drifting = true;
      car.speed = 30;
      car.lateral = 11.5;
      car.pos.y = 100;
      car.driftSpinT = spin;
      test.tick(1, car);
      expect(test.points).toBe(spin ? 4 : 11);
    }
  });

  it('discards only the active chain on contact at the finish', () => {
    const test = new Attempt(route);
    const car = new Vehicle('player', 'bavarian', 0);
    car.speed = 15;
    car.vel.set(0, 15);
    car.lateral = 15;
    car.drifting = true;
    car.pos.y = 20;
    test.tick(1, car);
    car.drifting = false;
    car.pos.y = 40;
    test.tick(1, car);
    const banked = test.points;
    expect(banked).toBeGreaterThan(0);
    car.drifting = true;
    car.pos.y = 60;
    test.tick(1, car);
    car.applyImpulse(-car.mass * 3, 0, 4);
    car.pos.y = 100;
    test.tick(1, car);
    expect(test.result?.value).toBe(banked);
  });

  it('rates drift scores at the inclusive medal boundaries', () => {
    course.targets.forEach((target, i) => expect(stars(course, target)).toBe(i + 1));
  });
});
