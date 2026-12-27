import { Vector2 } from 'three';
import { CONFIG } from './constants';
import type { VehicleType } from './types';
import { Vehicle } from './vehicle';

const dt = CONFIG.FIXED_DT;
const coast = { throttle: 0, steer: 0, brake: 0, handbrake: false };
const launch = { ...coast, steer: 1, handbrake: true };

function reversing(type: VehicleType = 'sedan', speed = 9): Vehicle {
  const car = new Vehicle('player', type, 0);
  car.speed = -speed;
  car.vel.set(0, -speed);
  return car;
}

describe('Reverse turn', () => {
  for (const direction of [-1, 1]) {
    it(`keeps momentum and exits forward for steering ${direction}`, () => {
      const car = reversing();
      for (let i = 0; i < 85; i++) {
        car.step(dt, { ...coast, steer: i < 35 ? direction : 0, handbrake: i < 15, throttle: i >= 40 ? 1 : 0 }, true);
        expect(car.vel.y).toBeLessThan(0);
        expect(car.drifting).toBeFalse();
        expect(car.driftSpinT).toBe(0);
      }
      expect(-direction * car.angle).toBeCloseTo(Math.PI, 0);
      expect(car.speed).toBeGreaterThan(5);
      for (let i = 0; i < 1 / dt && !car.drifting; i++) car.step(dt, launch, true);
      expect(car.drifting).toBeTrue();
    });
  }

  it('allows over-rotation but cannot add speed without throttle', () => {
    const car = reversing();
    for (let i = 0; i < 70; i++) {
      car.step(dt, { ...launch, handbrake: i < 12 }, true);
      expect(car.vel.length()).toBeLessThanOrEqual(9);
    }
    expect(-car.angle).toBeGreaterThan(Math.PI);
  });

  it('requires a fresh handbrake press, sufficient reverse speed and an eligible vehicle', () => {
    for (const car of [reversing('sedan', 5), reversing('truck'), reversing('bus'), reversing('moto', 1)]) {
      car.step(dt, launch, true);
      expect(Math.abs(car.angle)).toBeLessThan(.02);
    }
    const car = reversing();
    car.step(dt, { ...launch, steer: 0 }, true);
    car.step(dt, launch, true);
    expect(Math.abs(car.angle)).toBeLessThan(.02);
  });

  it('lets countersteering abort, and cancels the turn on a collision or respawn', () => {
    for (const action of ['counter', 'wall', 'vehicle', 'respawn']) {
      const car = reversing();
      for (let i = 0; i < 6; i++) car.step(dt, launch, true);
      if (action === 'wall') car.resolveWorldCollision(new Vector2(0, 1), dt, CONFIG.WALL_SURFACES.solid);
      if (action === 'vehicle') car.applyImpulse(car.mass * 4, 0, 5);
      if (action === 'respawn') car.respawn();
      for (let i = 0; i < 35; i++) car.step(dt, { ...coast, steer: action === 'counter' ? -1 : 0 }, true);
      expect(Math.abs(car.angle)).withContext(action).toBeLessThan(1.6);
    }
  });
});
