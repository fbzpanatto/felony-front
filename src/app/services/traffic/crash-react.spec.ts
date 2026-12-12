import { Vehicle } from '../../models/vehicle';
import { CONFIG } from '../../models/constants';
import { crashReact, spinKick, stepSpin } from './crash-react';

describe('traffic crash reaction', () => {
  function pair(ox: number, oz: number): { t: Vehicle; o: Vehicle } {
    const t = new Vehicle('traffic', 'sedan', 0);
    const o = new Vehicle('player', 'sedan', 0);
    t.pos.set(0, 0);
    t.angle = 0;
    t.driver = 'calm';
    o.pos.set(ox, oz);
    return { t, o };
  }

  it('spins the nose toward the push when hit at the front and away when hit at the rear', () => {
    const front = pair(-1, t0HalfLen());
    crashReact(front.t, front.o, 8 * front.t.mass, 0, 2);
    expect(front.t.spinRate).toBeGreaterThan(0);

    const rear = pair(-1, -t0HalfLen());
    crashReact(rear.t, rear.o, 8 * rear.t.mass, 0, 2);
    expect(rear.t.spinRate).toBeLessThan(0);
  });

  it('turns the heading toward +x for a positive spin and settles', () => {
    const { t, o } = pair(-1, t0HalfLen());
    crashReact(t, o, 20 * t.mass, 0, 20);
    expect(Math.abs(t.spinRate)).toBeLessThanOrEqual(CONFIG.TRAFFIC_SPIN_MAX);
    expect(t.shakenT).toBeGreaterThan(0);
    let state = stepSpin(t, 1 / 60);
    expect(Math.sin(t.angle)).toBeGreaterThan(0);
    for (let i = 0; i < 600 && state !== 'ended'; i++) state = stepSpin(t, 1 / 60);
    expect(state).toBe('ended');
    expect(t.spinRate).toBe(0);
  });

  it('spins a bus less than a sedan for the same hit', () => {
    const sedan = pair(-1, t0HalfLen());
    const bus = new Vehicle('traffic', 'bus', 0);
    const rammer = new Vehicle('player', 'sedan', 0);
    rammer.pos.set(-1, bus.halfLen);
    spinKick(sedan.t, sedan.o, 8, 0, 1);
    spinKick(bus, rammer, 8, 0, 1);
    expect(Math.abs(bus.spinRate)).toBeGreaterThan(0);
    expect(Math.abs(bus.spinRate)).toBeLessThan(Math.abs(sedan.t.spinRate));
  });

  it('keeps a large head-on impulse as push and lets a small one ride the lane speed', () => {
    const big = pair(0, t0HalfLen());
    big.t.speed = -5;
    crashReact(big.t, big.o, 0, -(CONFIG.TRAFFIC_KNOCK_PUSH + 1) * big.t.mass, 2);
    expect(big.t.speed).toBe(0);
    expect(big.t.push.y).toBeCloseTo(-5);

    const small = pair(0, t0HalfLen());
    small.t.speed = 2;
    crashReact(small.t, small.o, 0, -1 * small.t.mass, 2);
    expect(small.t.speed).toBe(2);
    expect(small.t.push.y).toBe(0);
  });

  it('a soft bump does not shake the driver', () => {
    const { t, o } = pair(0, -t0HalfLen());
    crashReact(t, o, 0, 1 * t.mass, CONFIG.TRAFFIC_SHAKEN_SPEED - 1);
    expect(t.shakenT).toBe(0);
  });

  function t0HalfLen(): number {
    return new Vehicle('traffic', 'sedan', 0).halfLen;
  }
});
