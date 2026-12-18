import { CONFIG } from '../../models/constants';
import type { VehicleRole, VehicleType } from '../../models/types';
import { Vehicle } from '../../models/vehicle';
import { vehicleContact } from '../traffic/trailer-contact';
import { attachTrailer } from '../traffic/trailer';
import { VehicleContact } from './vehicle-contact';

describe('shared vehicle contact', () => {
  const coast = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  const contact = new VehicleContact();

  function sideHit(a: VehicleRole, b: VehicleRole, type: VehicleType, speed: number, reverse = false) {
    const hitter = new Vehicle(a, 'sedan', 0);
    const target = new Vehicle(b, type, 0);
    hitter.angle = Math.PI / 2;
    hitter.pos.set(-hitter.halfLen - target.spec.wid / 2 + 0.05, -target.halfLen + 0.8);
    hitter.speed = speed;
    hitter.vel.set(speed, 0);
    if (reverse) contact.resolve(target, hitter, -1, 0, 0.05);
    else contact.resolve(hitter, target, 1, 0, 0.05);
    return { hitter, target };
  }

  it('keeps identical impacts and slide recovery independent of roles and pair order', () => {
    const run = (a: VehicleRole, b: VehicleRole, reverse: boolean) => {
      const { hitter, target } = sideHit(a, b, 'sedan', 12, reverse);
      expect(target.spinRate).toBeLessThan(0);
      expect(hitter.spinRate).not.toBe(0);
      expect(target.impactSliding).toBeTrue();
      expect(target.vel.x + hitter.vel.x).toBeCloseTo(12, 8);
      const result = [target.vel.x, hitter.vel.x, target.spinRate, hitter.spinRate];
      for (let n = 0; n < 120; n++) {
        target.step(CONFIG.FIXED_DT, coast, true);
        hitter.step(CONFIG.FIXED_DT, coast, true);
      }
      expect(target.impactSliding).toBeFalse();
      return [...result, target.pos.x, hitter.pos.x, target.angle, hitter.angle];
    };
    const reference = run('player', 'traffic', false);
    for (const a of ['traffic', 'player', 'police'] as const) {
      for (const b of ['traffic', 'player', 'police'] as const) {
        for (const reverse of [true, false]) {
          run(a, b, reverse).forEach((value, i) => expect(value).withContext(a + '/' + b).toBeCloseTo(reference[i], 7));
        }
      }
    }
  });

  for (const role of ['player', 'traffic', 'police'] as const) {
    it(`preserves forward motion and restores steering after a moving ${role} sideswipe`, () => {
      const a = new Vehicle(role, 'sedan', 0);
      const b = new Vehicle('traffic', 'sedan', 0);
      b.pos.set(a.spec.wid - 0.02, 3.8);
      a.speed = b.speed = 20;
      a.vel.set(4, 20);
      b.vel.set(0, 20);
      for (let frame = 0; frame < 30; frame++) {
        const hit = vehicleContact(a, b);
        if (hit?.collide) contact.resolve(a, b, -hit.nx, -hit.nz, hit.overlap);
        if (!frame) expect(a.impactSliding && b.impactSliding).toBeTrue();
        a.step(1 / 60, coast, true);
        b.step(1 / 60, coast, true);
      }
      for (const car of [a, b]) {
        expect(car.vel.y).toBeGreaterThan(18);
        expect(car.vel.length()).toBeLessThanOrEqual(20.4);
        expect(car.impactSliding).toBeFalse();
        expect(car.braking).toBeFalse();
      }
    });
  }

  it('preserves the recoil of a stopped vehicle hit from the front', () => {
    const a = new Vehicle('player', 'sedan', 0);
    const b = new Vehicle('traffic', 'sedan', 0);
    b.angle = Math.PI;
    b.pos.y = a.halfLen + b.halfLen - 0.1;
    a.speed = a.vel.y = 10;
    contact.resolve(a, b, 0, 1, 0.1);
    expect(b.impactSliding).toBeTrue();
    const start = b.pos.y;
    b.step(CONFIG.FIXED_DT, coast, true);
    expect(b.pos.y).toBeGreaterThan(start);
    b.respawn();
    expect(b.impactSliding).toBeFalse();
    expect(b.spinRate).toBe(0);
  });

  it('applies no torque at the center and no new impulse to separating bodies', () => {
    const a = new Vehicle('traffic', 'sedan', 0);
    const b = new Vehicle('traffic', 'sedan', 0);
    b.pos.y = a.halfLen + b.halfLen - 0.1;
    a.vel.y = 10;
    contact.resolve(a, b, 0, 1, 0.1);
    expect(a.spinRate).toBe(0);
    expect(b.spinRate).toBe(0);
    expect(b.vel.y - a.vel.y).toBeCloseTo(CONFIG.VEHICLE_RESTITUTION * 10);
    expect(contact.resolve(a, b, 0, 1, 0.01)).toBe(0);
    expect(b.vel.y - a.vel.y).toBeCloseTo(CONFIG.VEHICLE_RESTITUTION * 10);
  });

  it('accounts for rotation at the contact and reverses yaw for front and rear hits', () => {
    const a = new Vehicle('traffic', 'sedan', 0);
    const b = new Vehicle('traffic', 'sedan', 0);
    a.angle = Math.PI / 2;
    a.pos.set(-a.halfLen - b.spec.wid / 2, b.halfLen - 0.8);
    a.vel.x = 12;
    contact.resolve(a, b, 1, 0, 0.01);
    expect(b.spinRate).toBeCloseTo(-sideHit('traffic', 'traffic', 'sedan', 12).target.spinRate);
    expect(contact.resolve(a, b, 1, 0, 0.01)).toBe(0);
  });

  for (const type of ['bus', 'truck', 'semi'] as const) {
    it(`keeps ${type} stable under a sedan impact and allows a heavy hit to move it`, () => {
      const { target } = sideHit('player', 'traffic', type, 20);
      expect(target.impactSliding).toBeFalse();
      expect(Math.abs(target.spinRate)).toBeGreaterThan(0);
      expect(Math.abs(target.spinRate)).toBeLessThan(0.6);
      const truck = new Vehicle('traffic', 'truck', 0);
      truck.vel.x = 20;
      contact.resolve(truck, target, 1, 0, 0.05);
      expect(target.impactSliding).toBeTrue();
      const speed = target.vel.length();
      for (let i = 0; i < 30; i++) target.step(1 / 120, coast, true);
      expect(target.vel.length()).toBeLessThan(speed / 2);
    });
  }

  it('transfers trailer hits to the combined mass of the rig', () => {
    const tractor = new Vehicle('traffic', 'semi', 0);
    const trailer = attachTrailer(tractor);
    const car = new Vehicle('player', 'sedan', 0);
    car.pos.set(trailer.pos.x - 2, trailer.pos.y);
    car.vel.x = 12;
    contact.resolve(car, trailer, 1, 0, 0.1);
    expect(tractor.vel.x).toBeGreaterThan(0);
    expect(car.mass * car.vel.x + (tractor.mass + trailer.mass) * tractor.vel.x).toBeCloseTo(12 * car.mass);
  });
});
