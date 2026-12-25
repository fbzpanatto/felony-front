import { Vector2 } from 'three';
import { CONFIG } from './constants';
import { Vehicle } from './vehicle';

describe('Wall response', () => {
  const dt = CONFIG.FIXED_DT;
  const wall = new Vector2(-1, 0);
  const gas = { throttle: 1, brake: 0, steer: 0, handbrake: false };
  const surfaces = CONFIG.WALL_SURFACES;

  /** Kilometres per hour, `degrees` into a wall at x = 0, with the body turned `slip` degrees away from the travel. */
  function drive(kmh: number, degrees: number, slip = 0, rail = true, surface = surfaces.solid): { speed: number; after: number; inward: number } {
    const car = new Vehicle('player', 'bavarian', 0);
    const travel = degrees * Math.PI / 180, v = kmh / 3.6;
    car.angle = travel - slip * Math.PI / 180;
    car.vel.set(Math.sin(travel) * v, Math.cos(travel) * v);
    car.speed = v;
    car.lateral = car.vel.x * Math.cos(car.angle) - car.vel.y * Math.sin(car.angle);
    car.drifting = slip > 0;
    car.driftSide = -Math.sign(slip);
    const reach = () => Math.abs(Math.sin(car.angle)) * car.halfLen + Math.abs(Math.cos(car.angle)) * car.spec.wid / 2;
    car.pos.x = -reach() + .001;
    let after = 0;
    for (let i = 0; i < 120; i++) {
      const over = car.pos.x + reach();
      if (rail && over > 0) {
        car.pos.x -= over;
        car.resolveWorldCollision(wall, dt, surface);
      }
      if (!i) after = car.groundSpeed() * 3.6;
      car.step(dt, gas, true);
    }
    return { speed: car.groundSpeed() * 3.6, after, inward: -Math.atan2(car.vel.x, car.vel.y) * 180 / Math.PI };
  }

  it('makes a tail slap in a drift slower than missing the rail', () => {
    for (const kmh of [90, 120]) for (const degrees of [20, 30, 40]) {
      expect(drive(kmh, degrees, 35).speed).withContext(kmh + '@' + degrees).toBeLessThan(drive(kmh, degrees, 35, false).speed);
    }
  });

  it('leaves a tail slap running along the rail instead of cutting back across the road', () => {
    for (const surface of [surfaces.solid, surfaces.bank]) for (const kmh of [60, 90, 120]) for (const degrees of [15, 20, 25]) {
      expect(drive(kmh, degrees, 35, true, surface).inward).withContext(kmh + '@' + degrees).toBeLessThan(7);
    }
  });

  it('keeps the slide and its pace when the tail only brushes the rail', () => {
    for (const push of [.05, .5, 1.5]) {
      const car = new Vehicle('player', 'bavarian', 0);
      car.angle = -45 * Math.PI / 180;
      car.vel.set(push, 22);
      car.speed = car.vel.length();
      car.drifting = true;
      car.driftSide = -1;
      const before = car.speed;
      car.resolveWorldCollision(wall, dt, surfaces.solid);
      car.vel.x = -.5;
      for (let i = 0; i < 20; i++) {
        car.resolveWorldCollision(wall, dt, surfaces.solid);
      }
      expect(car.drifting).withContext(push + ' m/s').toBeTrue();
      expect(car.speed).withContext(push + ' m/s').toBeGreaterThan(before * .93);
    }
  });

  it('charges more for a harder hit and almost nothing for a brush', () => {
    const lost = [4, 10, 20, 30].map(degrees => 1 - drive(90, degrees).after / 90);
    expect(lost[0]).toBeLessThan(.03);
    for (let i = 1; i < lost.length; i++) expect(lost[i]).toBeGreaterThan(lost[i - 1]);
    expect(lost[2]).toBeGreaterThan(.12);
    expect(lost[3]).toBeLessThan(.6);
  });

  it('bleeds speed for as long as the car is pressed on the wall', () => {
    const car = new Vehicle('player', 'bavarian', 0);
    car.vel.set(1, 25);
    car.resolveWorldCollision(wall, dt, surfaces.solid);
    let speed = car.vel.y;
    for (let i = 0; i < 10; i++) {
      car.vel.set(1, speed);
      car.resolveWorldCollision(wall, dt, surfaces.solid);
      expect(car.vel.y).toBeLessThan(speed);
      speed = car.vel.y;
    }
  });

  it('digs into a dirt bank harder than into a rail, without throwing the car back', () => {
    for (const degrees of [15, 30]) {
      expect(drive(90, degrees, 0, true, surfaces.bank).after).toBeLessThan(drive(90, degrees).after);
    }
    const car = new Vehicle('player', 'delta', 0);
    car.vel.set(10, 20);
    car.resolveWorldCollision(wall, dt, surfaces.bank);
    expect(car.vel.x).toBeCloseTo(0, 6);
  });
});
