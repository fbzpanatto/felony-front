import { VEHICLE_SPECS } from '../../models/constants';
import { DriftRun, encodeKeys, splitInputs } from '../challenges/drift-run';
import { camposRoute } from '../challenges/mountain/campos-route';
import '../challenges/mountain/campos-fixture';
import { DriveControls } from './drive-controls';
import { MOUSE_DEAD_ZONES, MOUSE_RANGES, MouseSteering, type MousePreference } from './mouse-steering';

describe('Mouse steering', () => {
  const pad = { steer: .4, throttle: .7, brake: .1 };
  const on: MousePreference = { enabled: true, range: 1080, deadZone: 0, lines: true };
  let wheel: MouseSteering;

  beforeEach(() => { wheel = new MouseSteering(); });

  it('maps each half of the screen to full lock and stops at the edges', () => {
    wheel.configure(on, true);
    wheel.move(250, 1000);
    for (let i = 0; i < 120; i++) expect(wheel.drive()?.steer).toBe(-.5);
    wheel.move(9000, 1000);
    expect(wheel.drive()?.steer).toBe(-1);
    wheel.move(-250, 1000);
    expect(wheel.drive()?.steer).toBe(-.5);
    wheel.move(-9000, 1000);
    expect(wheel.drive()?.steer).toBe(1);
    wheel.center();
    expect(wheel.drive()?.steer).toBe(0);
  });

  it('keeps the drawn arrow under the hand up and down the screen without steering', () => {
    wheel.configure(on, true);
    const start = wheel.height();
    wheel.move(0, 1000, window.innerHeight * .1);
    expect(wheel.height()).toBeCloseTo(start + .1, 5);
    expect(wheel.drive()?.steer).toBe(0);
    wheel.move(0, 1000, -9 * window.innerHeight);
    expect(wheel.height()).toBe(0);
  });

  it('stays straight inside the dead zone and leaves it from zero, still reaching full lock', () => {
    for (const deadZone of MOUSE_DEAD_ZONES) {
      wheel.configure({ ...on, deadZone }, true);
      wheel.move(deadZone * 5, 1000);
      expect(wheel.drive()?.steer).toBeCloseTo(0, 9);
      wheel.move(1, 1000);
      expect(wheel.turn()).toBeGreaterThan(0);
      expect(wheel.turn()).toBeLessThan(.01);
      wheel.move(-9000, 1000);
      expect(wheel.drive()?.steer).toBe(1);
    }
  });

  it('reaches full lock sooner with less travel, clear of any dead zone, and reverses at once', () => {
    for (const range of MOUSE_RANGES) for (const deadZone of [0, ...MOUSE_DEAD_ZONES] as const) {
      wheel.configure({ ...on, range, deadZone }, true);
      const full = deadZone / 100 + (1 - deadZone / 100) * range / 1080;
      wheel.move(1000 * full / 2 - 1, 1000);
      expect(wheel.turn()).toBeLessThan(1);
      wheel.move(9000, 1000);
      expect(wheel.angle()).toBeCloseTo(range / 2, 9);
      wheel.move(-1, 1000);
      expect(wheel.turn()).toBeLessThan(1);
    }
  });

  it('only owns steering during capture and centers on unlock, pause or exit', () => {
    expect(wheel.drive(pad)).toBe(pad);
    wheel.configure(on, false);
    wheel.move(300, 1000);
    expect(wheel.drive()).toBeUndefined();
    wheel.configure(on, true);
    wheel.move(-100, 1000);
    wheel.configure(on, true);
    expect(wheel.drive(pad)).toEqual({ steer: .2, throttle: .7, brake: .1 });
    expect(pad.steer).toBe(.4);
    wheel.configure(on, false);
    expect(wheel.drive(pad)).toBe(pad);
    wheel.configure(on, true);
    expect(wheel.pointer()).toBe(0);
    wheel.move(40, 1000);
    wheel.configure(undefined, true);
    expect(wheel.pointer()).toBe(0);
    expect(wheel.drive()).toBeUndefined();
  });

  it('keeps the keyboard pedals and directional override usable', () => {
    const controls = new DriveControls();
    const settings = { keyboardThrottle: () => ({ linearity: 0, saturation: 80 }) };
    const player = { drifting: false, usesDriftBrake: true, speed: 20 };
    wheel.configure(on, true);
    wheel.move(250, 1000);
    controls.read(.5, { KeyW: true }, false, settings, player, wheel.drive());
    expect(controls.input).toEqual({ steer: -.5, throttle: .8, brake: 0, handbrake: false });
    controls.read(1, { KeyA: true, KeyS: true }, false, settings, player, wheel.drive());
    expect(controls.input.steer).toBe(1);
    expect(controls.input.brake).toBe(1);
    controls.read(.01, {}, false, settings, player, wheel.drive());
    expect(controls.input.steer).toBe(-.5);
  });

  it('replays mouse and keyboard together through the existing analog format', () => {
    const start = () => new DriftRun(camposRoute(), 'kanjo', VEHICLE_SPECS.kanjo, { linearity: 0, saturation: 100 });
    const live = start(), replay = start();
    wheel.configure(on, true);
    let recording = '';
    for (let i = 0; i < 120; i++) {
      wheel.move(i < 60 ? -1 : 2, 900);
      const tick = encodeKeys({ KeyW: true }, false, wheel.drive());
      live.tick(tick);
      recording += tick;
    }
    for (const tick of splitInputs(recording)) replay.tick(tick);
    expect(live.controls.input.steer).toBeCloseTo(-60 / 450, 3);
    expect(replay.car.pos).toEqual(live.car.pos);
    expect(replay.car.angle).toBe(live.car.angle);
  });

  it('preserves keyboard throttle feathering in a slide without slowing gamepad release', () => {
    const settings = { keyboardThrottle: () => ({ linearity: 0, saturation: 100 }) };
    const player = { drifting: true, usesDriftBrake: true, speed: 20 };
    const keys = new DriveControls(), mouse = new DriveControls();
    wheel.configure(on, true);
    for (const KeyW of [true, true, true, false, false, true]) {
      keys.read(.03, { KeyW }, false, settings, player);
      mouse.read(.03, { KeyW }, false, settings, player, wheel.drive());
      expect(mouse.input.throttle).toBe(keys.input.throttle);
    }
    mouse.read(.03, {}, false, settings, player, wheel.drive(pad));
    expect(mouse.input.throttle).toBe(.7);
    mouse.read(.03, {}, false, settings, player, wheel.drive({ ...pad, throttle: 0 }));
    expect(mouse.input.throttle).toBe(0);
  });
});
