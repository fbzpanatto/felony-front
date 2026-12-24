import { VEHICLE_SPECS } from '../../models/constants';
import { DriftRun, encodeKeys, splitInputs } from '../challenges/drift-run';
import { camposRoute } from '../challenges/mountain/campos-route';
import '../challenges/mountain/campos-fixture';
import { DriveControls } from './drive-controls';
import { MOUSE_RANGES, MouseSteering } from './mouse-steering';

describe('Mouse steering', () => {
  const pad = { steer: .4, throttle: .7, brake: .1 };
  let wheel: MouseSteering;

  beforeEach(() => { wheel = new MouseSteering(); });

  it('uses the full travel in either direction, holds still and reverses immediately at the stops', () => {
    for (const range of MOUSE_RANGES) {
      wheel.configure(range, true);
      wheel.move(range / 4);
      expect(wheel.drive()?.steer).toBe(-.5);
      for (let i = 0; i < 120; i++) expect(wheel.drive()?.steer).toBe(-.5);
      wheel.move(range);
      expect(wheel.drive()?.steer).toBe(-1);
      wheel.move(-1);
      expect(wheel.angle()).toBe(range / 2 - 1);
      wheel.move(-range);
      expect(wheel.drive()?.steer).toBe(1);
      wheel.center();
      expect(wheel.angle()).toBe(0);
    }
  });

  it('only owns steering during capture and clears the angle on unlock, pause or exit', () => {
    expect(wheel.drive(pad)).toBe(pad);
    wheel.configure(900, false);
    wheel.move(300);
    expect(wheel.drive()).toBeUndefined();
    wheel.configure(900, true);
    wheel.move(-90);
    wheel.configure(900, true);
    expect(wheel.drive(pad)).toEqual({ steer: .2, throttle: .7, brake: .1 });
    expect(pad.steer).toBe(.4);
    wheel.configure(900, false);
    expect(wheel.drive(pad)).toBe(pad);
    wheel.configure(900, true);
    expect(wheel.angle()).toBe(0);
    wheel.move(40);
    wheel.configure(0, true);
    expect(wheel.angle()).toBe(0);
    expect(wheel.drive()).toBeUndefined();
  });

  it('keeps the keyboard pedals and directional override usable', () => {
    const controls = new DriveControls();
    const settings = { keyboardThrottle: () => ({ linearity: 0, saturation: 80 }) };
    const player = { drifting: false, usesDriftBrake: true };
    wheel.configure(900, true);
    wheel.move(225);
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
    wheel.configure(900, true);
    let recording = '';
    for (let i = 0; i < 120; i++) {
      wheel.move(i < 60 ? -1 : 2);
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
    const player = { drifting: true, usesDriftBrake: true };
    const keys = new DriveControls(), mouse = new DriveControls();
    wheel.configure(900, true);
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
