import { signal } from '@angular/core';
import { Group, Mesh } from 'three';
import { CONFIG } from '../../models/constants';
import { Vehicle } from '../../models/vehicle';
import { DriveControls } from './drive-controls';

const dt = CONFIG.FIXED_DT;
const stockThrottle = { keyboardThrottle: signal({ linearity: 0, saturation: 100 }).asReadonly() };
const driver = () => new Vehicle('player', 'sedan', 0, { variant: 0 });

describe('Shared driving and guarded motion', () => {
  it('feathers keyboard throttle and slows steering in a drift without changing brake timing or dipping on exit', () => {
    const controls = new DriveControls();
    const player = driver();
    const keys = { KeyW: true, KeyS: true };
    const rise = CONFIG.DRIFT_THROTTLE_LINEARITY / 100;
    player.drifting = true;
    controls.read(0.05, keys, false, stockThrottle, player);
    expect(controls.input.throttle).toBeCloseTo(0.05 / rise, 12);
    expect(controls.input.brake).toBeCloseTo(1 / 3);
    controls.read(0.25, { KeyW: true }, false, stockThrottle, player);
    const held = controls.input.throttle;
    expect(held).toBeCloseTo(0.3 / rise, 12);
    controls.read(0.1, {}, false, stockThrottle, player);
    expect(controls.input.throttle).toBeCloseTo(held - 0.1 / CONFIG.DRIFT_THROTTLE_FALL, 12);
    controls.read(0.05, { KeyW: true }, false, stockThrottle, player);
    const feathered = controls.input.throttle;
    player.drifting = false;
    controls.read(dt, { KeyW: true }, false, stockThrottle, player);
    expect(controls.input.throttle).toBeGreaterThanOrEqual(feathered);
    player.drifting = true;
    controls.read(0.1, { KeyD: true }, false, stockThrottle, player);
    expect(controls.input.steer).toBeCloseTo(-0.1 / (CONFIG.DRIFT_STEER_LINEARITY / 100), 12);
    controls.read(0.1 * CONFIG.STEER_BASE_LINEARITY / CONFIG.DRIFT_STEER_LINEARITY, {}, false, stockThrottle, player);
    expect(controls.input.steer).toBeCloseTo(0, 12);
  });

  it('shares brake, steer, drift and nitro input with the stock vehicle', () => {
    const controls = new DriveControls();
    const player = driver();
    const keys = { KeyD: true, ArrowUp: true, KeyS: true, Space: true, ShiftLeft: true };
    const pedalTime = CONFIG.THROTTLE_BASE_LINEARITY / 100;
    const steerTime = CONFIG.STEER_BASE_LINEARITY / 100;
    for (let frame = 1; frame <= Math.ceil(Math.max(pedalTime, steerTime) / dt); frame++) {
      controls.read(dt, keys, false, stockThrottle, player);
      const pedal = Math.min(1, frame * dt / pedalTime);
      expect(controls.input.throttle).toBeCloseTo(pedal, 12);
      expect(controls.input.brake).toBeCloseTo(pedal, 12);
      expect(controls.input.steer).toBeCloseTo(-Math.min(1, frame * dt / steerTime), 12);
      expect(controls.input.handbrake).toBeTrue();
      expect(controls.boosting).toBe(player.usesDriftBrake);
    }
    expect(controls.input).toEqual({ throttle: 1, brake: 1, steer: -1, handbrake: true });
    controls.read(dt, { KeyW: true, ShiftRight: true }, false, stockThrottle, player);
    expect(controls.input).toEqual({ throttle: 1, brake: 0, steer: -1 + dt / steerTime, handbrake: false });
    expect(controls.speedMultiplier(player)).toBe(CONFIG.BOOST_MULT);
    controls.advanceBoost(dt, player);
    expect(controls.boost).toEqual(CONFIG.BOOST_MAX - CONFIG.BOOST_DRAIN * dt);
  });

  it('checks the proposed position and yaw before publishing the pose', () => {
    const actor = driver();
    actor.pos.set(2, 4);
    actor.speed = 24;
    actor.vel.set(0, actor.speed);
    const motion = jasmine.createSpy('motion').and.callFake((x: number, z: number, angle: number) => {
      expect(actor.pos.toArray()).toEqual([2, 4]);
      expect(actor.angle).toBe(0);
      expect(x).toBeGreaterThan(2);
      expect(z).toBeGreaterThan(4);
      expect(angle).toBeGreaterThan(0);
      return false;
    });
    const distance = actor.step(dt, { throttle: 1, brake: 0, steer: 1, handbrake: false }, true, 0, { canMove: motion });
    expect(motion).toHaveBeenCalledTimes(1);
    expect(distance).toBe(0);
    expect(actor.pos.toArray()).toEqual([2, 4]);
    expect(actor.angle).toBe(0);
  });

  it('matches unguarded motion exactly when the candidate is accepted', () => {
    const legacy = driver(), accepted = driver();
    const controls = { throttle: 1, brake: 0, steer: 0.22, handbrake: false };
    for (let frame = 0; frame < 120; frame++) {
      expect(accepted.step(dt, controls, true, 0, { canMove: () => true })).toBe(legacy.step(dt, controls, true));
    }
    expect(accepted.pos.toArray()).toEqual(legacy.pos.toArray());
    expect(accepted.vel.toArray()).toEqual(legacy.vel.toArray());
    expect(accepted.angle).toBe(legacy.angle);
  });

  it('applies lighter terrain resistance to paving than to flat grass', () => {
    const rig = () => {
      const actor = driver();
      actor.mesh = new Group();
      actor.body = new Group();
      actor.mesh.add(actor.body);
      const wheel = new Mesh();
      wheel.position.set(1, 0.38, 1.4);
      actor.body.add(wheel);
      actor.wheels = [wheel];
      actor.rigSuspension();
      actor.groundAt = () => 0;
      return actor;
    };
    const legacy = rig(), asphalt = rig(), paving = rig(), grass = rig();
    const grassAt = jasmine.createSpy('flat grass').and.returnValue('grass' as const);
    const controls = { throttle: 1, brake: 0, steer: 0, handbrake: false };
    for (let frame = 0; frame < 120; frame++) {
      legacy.step(dt, controls, false);
      asphalt.step(dt, controls, true, 0, { surfaceAt: () => 'asphalt' });
      paving.step(dt, controls, false, 0, { surfaceAt: () => 'paving' });
      grass.step(dt, controls, false, 0, { surfaceAt: grassAt });
    }
    expect(grassAt).toHaveBeenCalledTimes(120);
    expect(asphalt.speed).toBe(legacy.speed);
    expect(paving.speed).toBeLessThan(asphalt.speed);
    expect(grass.speed).toBeLessThan(paving.speed);
  });
  it('maps every wheel finish to its CONFIG offroad fraction and keeps steady speed in band', () => {
    const car = driver();
    expect(car.offroadFraction(false, () => 'asphalt')).toBe(0);
    expect(car.offroadFraction(false, () => 'paving')).toBe(CONFIG.OFFROAD_PAVING);
    expect(car.offroadFraction(false, () => 'grass')).toBe(CONFIG.OFFROAD_GRASS);
    const steady = (finish: 'asphalt' | 'paving' | 'grass'): number => {
      const actor = new Vehicle('player', 'gol', 0, { variant: 0 });
      for (let frame = 0; frame < 40 / dt; frame++) {
        actor.step(dt, { throttle: 1, brake: 0, steer: 0, handbrake: false }, finish === 'asphalt', 0, { surfaceAt: () => finish });
      }
      return actor.speed;
    };
    const asphalt = steady('asphalt');
    expect(steady('paving') / asphalt).toBeGreaterThan(0.75);
    expect(steady('paving') / asphalt).toBeLessThan(0.85);
    expect(steady('grass') / asphalt).toBeGreaterThan(0.38);
    expect(steady('grass') / asphalt).toBeLessThan(0.55);
  });
});
