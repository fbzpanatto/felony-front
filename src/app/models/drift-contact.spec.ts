import { Vector2 } from 'three';
import { CONFIG } from './constants';
import { useBaseDrift } from './drift-modes/base-drift.fixture';
import { Vehicle } from './vehicle';

describe('Drift contact recovery', () => {
  useBaseDrift();
  const normal = new Vector2(-1, 0);
  const held = { throttle: 1, brake: 0, steer: 0, handbrake: true };
  const dt = CONFIG.FIXED_DT;

  function drifting(): Vehicle {
    const car = new Vehicle('player', 'bavarian', 0);
    car.speed = 25;
    car.vel.set(0, 25);
    car.step(dt, held, true);
    expect(car.drifting).toBeTrue();
    return car;
  }

  it('tolerates a scrape and counts time only once for simultaneous contacts', () => {
    const car = drifting();
    car.vel.x = 1;
    for (let i = 0; i < 20; i++) car.resolveWorldCollision(normal, dt, CONFIG.WALL_SURFACES.solid);
    expect(car.drifting).toBeTrue();
    for (let i = 0; i < 40; i++) {
      car.step(dt, held, true);
      car.vel.x = 0;
      car.resolveWorldCollision(normal, dt, CONFIG.WALL_SURFACES.solid);
      if (i >= 8) expect(car.drifting).toBeFalse();
    }
    expect(car.driftBlocked).toBeTrue();
    for (let i = 0; i < 20; i++) car.step(dt, held, true);
    expect(car.drifting).toBeTrue();
  });

  it('cuts kick and assist immediately on a moderate hit while retaining momentum', () => {
    const car = drifting();
    car.driftKickT = 0.1;
    car.vel.set(4, 24);
    car.resolveWorldCollision(normal, dt, CONFIG.WALL_SURFACES.solid);
    expect(car.drifting).toBeFalse();
    expect(car.driftKickT).toBe(0);
    expect(car.driftCarry).toBe(0);
    expect(car.traumaTimer).toBe(0);
    expect(car.vel.y).toBeGreaterThan(20);
    car.step(dt, { ...held, steer: 1 }, true);
    expect(car.steer).toBeGreaterThan(0);
    expect(car.drifting).toBeFalse();
  });

  it('cuts a spin on a hard impact and clears the lock on respawn', () => {
    const car = drifting();
    car.driftSpinT = 1;
    car.applyImpulse(-car.mass * 4, 0, 14);
    expect(car.driftSpinT).toBe(0);
    expect(car.drifting).toBeFalse();
    expect(car.traumaTimer).toBeGreaterThan(0);
    car.respawn();
    expect(car.driftBlocked).toBeFalse();
  });
});
