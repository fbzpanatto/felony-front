import './mountain/campos-fixture';
import { VEHICLE_SPECS } from '../../models/constants';
import { Vehicle } from '../../models/vehicle';
import { Attempt } from './attempt';
import { DriftSetup, driftCars } from './drift-setup';
import { camposChallenge, camposRoute } from './mountain/campos-route';

describe('Drift test track', () => {
  const setup = () => new DriftSetup(() => 100);

  it('applies only the available PF to a stock car', () => {
    const test = setup();
    test.select('kanjo');
    test.allocate('control', 33);
    test.allocate('accel', 95);
    expect(test.remaining()).toBe(0);
    expect(test.build().upgrades).toEqual(jasmine.objectContaining({ grip: 17, maxLateralG: 16, accel: 67 }));
    test.allocate('hp', -1);
    test.allocate('mass', NaN);
    expect(test.remaining()).toBe(0);
    test.stock();
    expect(test.remaining()).toBe(100);
    expect(test.build().type).toBe('kanjo');
  });

  it('contains every drift-capable model on both rails in both directions', () => {
    const eligible = (Object.keys(VEHICLE_SPECS) as Vehicle['type'][]).filter(type =>
      new Vehicle('player', type, 0xffffff).usesDriftBrake);
    expect(driftCars.map(c => c.id).sort()).toEqual(eligible.sort());
    for (const direction of ['down', 'up'] as const) {
      const route = camposRoute(direction);
      for (const { id } of driftCars) {
        for (const side of [-1, 1]) {
          const car = new Vehicle('player', id, 0xffffff);
          const { p, tx, tz, radius } = route.sections[150];
          const nx = tz * side, nz = -tx * side;
          car.angle = Math.atan2(nx, nz);
          car.pos.set(p.x + nx * (radius + 6), p.z + nz * (radius + 6));
          car.vel.set(nx * 50, nz * 50);
          route.collide(car, p.x, p.z, car.angle);
          expect(route.sample(car.pos.x, car.pos.y).offset).withContext(id).toBeLessThan(radius);
          expect(car.vel.x * nx + car.vel.y * nz).withContext(id).toBeLessThan(2);
        }
      }
    }
  });

  it('finishes the full course with points and medals', () => {
    const route = camposRoute();
    const attempt = new Attempt(route.course);
    const car = new Vehicle('player', 'kanjo', 0xffffff);
    car.vel.set(0, 32);
    car.speed = 32;
    car.drifting = true;
    expect(attempt.remaining).toBe(route.course.length);
    route.course.gates.forEach(([x, z], i) => {
      car.pos.set(x, z);
      car.slipAngle = Math.floor(i / 10) % 2 ? .3 : -.3;
      attempt.tick(0.2, car);
    });
    expect(attempt.remaining).toBe(0);
    expect(attempt.points).toBeGreaterThan(camposChallenge.targets[2]);
    expect(attempt.result).toEqual({ value: attempt.points, stars: 3, reason: '' });
  });
});
