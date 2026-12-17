import './mountain/campos-fixture';
import { Vehicle } from '../../models/vehicle';
import { Attempt } from './attempt';
import { Course, stars } from './course';
import { camposChallenge as course } from './mountain/campos-route';

describe('Mountain drift', () => {
  const route: Course = { ...course, start: [0, 0], gates: [[0, 100]], gateWidths: [3], length: 100 };

  it('awards nothing for speed and time without drift', () => {
    const test = new Attempt(route);
    const car = new Vehicle('player', 'bavarian', 0);
    car.vel.set(0, 25);
    for (const z of [25, 10, 25, 50, 100]) {
      car.pos.y = z;
      test.tick(1, car);
      expect(test.points).toBe(0);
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
    expect(test.remaining).toBeCloseTo(30);
    expect(test.points).toBe(0);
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
      car.slipAngle = .35;
      car.pos.y = 100;
      car.driftSpinT = spin;
      test.tick(1, car);
      if (spin) expect(test.points).toBe(0);
      else expect(test.points).toBeGreaterThan(0);
    }
  });

  it('discards only the active chain on contact at the finish', () => {
    const test = new Attempt(route);
    const car = new Vehicle('player', 'bavarian', 0);
    car.speed = 15;
    car.vel.set(0, 15);
    car.slipAngle = .35;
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
    expect(test.result?.value).toBe(banked + test.score.timePoints);
    expect(test.score.combo).toBe(0);
  });

  it('only counts new road and drops short or shallow slides', () => {
    const test = new Attempt(route);
    const car = new Vehicle('player', 'bavarian', 0);
    car.drifting = true;
    car.speed = 25;
    car.vel.set(0, 25);
    car.slipAngle = .3;
    car.pos.y = 10;
    test.tick(.4, car);
    car.pos.y = 5;
    test.tick(.2, car);
    const points = test.points;
    expect(points).toBeGreaterThan(0);
    for (const [z, dt, angle] of [[10, .5, .3], [14, .2, .3], [25, .5, .05], [26, .1, 0]]) {
      car.pos.y = z;
      car.slipAngle = angle;
      test.tick(dt, car);
    }
    expect(test.points).toBe(points);
  });

  it('links opposite sides, caps the bonus and expires it after three seconds', () => {
    const { score } = new Attempt(route);
    const car = new Vehicle('player', 'bavarian', 0);
    car.drifting = true;
    car.speed = 20;
    for (let i = 0; i < 6; i++) {
      car.slipAngle = i % 2 ? -.3 : .3;
      score.tick(.5, car, 2);
      score.tick(.5, car, 0);
      expect(score.combo).toBe(Math.min(5, i + 1));
    }
    score.tick(3, car, 0);
    expect(score.combo).toBe(0);
  });

  it('previews valid slides, weights them by distance and drops a spin from the HUD', () => {
    const { score } = new Attempt(route);
    const car = new Vehicle('player', 'bavarian', 0);
    car.drifting = true;
    car.speed = 150 / 3.6;
    car.vel.set(0, car.speed);
    car.slipAngle = 25 * Math.PI / 180;
    score.tick(.2, car, 5);
    expect(score.driftMeters).toBe(0);
    expect(score.averageDriftSpeed).toBeNull();
    score.tick(1.8, car, 75);
    expect(score.driftMeters).toBe(80);
    expect(score.averageDriftSpeed).toBeCloseTo(150 / 3.6);
    expect(score.total).toBe(0);
    score.tick(.1, car, 0);
    car.slipAngle *= -2;
    car.vel.set(0, car.speed / 2);
    score.tick(2, car, 20);
    expect(score.driftMeters).toBe(100);
    expect(score.averageDriftSpeed).toBeCloseTo(135 / 3.6);
    car.driftSpinT = 1;
    score.tick(.1, car, 1);
    expect(score.driftMeters).toBe(80);
    expect(score.averageDriftSpeed).toBeCloseTo(150 / 3.6);
  });

  it('weights drift, speed and finishing pace independently', () => {
    for (const [time, bonus] of [[360000, 3200], [420000, 2400], [510000, 1200], [600000, 0]]) {
      const { score } = new Attempt(route);
      const car = new Vehicle('player', 'bavarian', 0);
      car.drifting = true;
      car.speed = 150 / 3.6;
      car.vel.set(0, car.speed);
      car.slipAngle = 25 * Math.PI / 180;
      score.tick(60, car, 2400, time);
      expect(score.pace(time)).toBeCloseTo(bonus / 2400);
      expect([score.driftPoints, score.speedPoints, score.timePoints]).toEqual([7200, 2400, bonus]);
    }
  });

  it('continues scoring longer, faster and steeper slides beyond the reference values', () => {
    const car = new Vehicle('player', 'bavarian', 0);
    car.drifting = true;
    car.speed = 180 / 3.6;
    car.vel.set(0, car.speed);
    car.slipAngle = 35 * Math.PI / 180;
    const test = new Attempt(route);
    test.score.tick(60, car, 3000, 420000);
    expect(test.score.driftPoints).toBeGreaterThan(9000);
    expect(test.score.speedPoints).toBeGreaterThan(3000);
    expect(test.score.timePoints).toBe(3000);
    expect(test.points).toBeGreaterThan(15000);
  });

  it('rates drift scores at the inclusive medal boundaries', () => {
    expect(stars(course, 7999)).toBe(2);
    expect(stars(course, 8000)).toBe(3);
    course.targets.forEach((target, i) => expect(stars(course, target)).toBe(i + 1));
  });
});
