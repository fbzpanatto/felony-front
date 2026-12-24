import { VEHICLE_SPECS } from '../../models/constants';
import { DriftRun, encodeKeys, splitInputs } from '../challenges/drift-run';
import { camposRoute } from '../challenges/mountain/campos-route';
import '../challenges/mountain/campos-fixture';
import { CONTROL_DEFAULTS, ControlsService, PAD_DEFAULTS } from './controls.service';
import { GamepadInput, steering, stick, trigger, type PadPort } from './gamepad';

const FRAME = 1 / 60;

function pad(down: Readonly<Record<number, number>> = {}, axes = [0, 0, 0, 0], id = 'DualShock', mapping: GamepadMappingType = 'standard'): Gamepad {
  const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: (down[i] ?? 0) > .5, touched: false, value: down[i] ?? 0 }));
  return { id, index: 0, connected: true, mapping, axes, buttons, timestamp: 0 } as unknown as Gamepad;
}

function port() {
  const spy = jasmine.createSpyObj<PadPort>('port', { key: undefined, bindings: CONTROL_DEFAULTS, look: undefined, recenter: undefined, inCar: true, steerLinearity: 0,
    navigate: undefined, confirm: undefined, back: undefined, unsupported: undefined, buttons: PAD_DEFAULTS.standard });
  spy.buttons.and.callFake(kind => PAD_DEFAULTS[kind]);
  return spy;
}

describe('Gamepad', () => {
  it('ignores a resting stick and reaches full travel without a jump', () => {
    expect(stick(.08, .08)).toEqual({ x: 0, y: 0 });
    expect(steering(-1)).toBe(1);
    expect(steering(1)).toBe(-1);
    expect(Math.abs(steering(.13))).toBeLessThan(.01);
    expect(trigger(1)).toBe(1);
    expect(trigger(.02)).toBe(0);
  });

  it('delivers partial pedals at once and gives the car back to the keyboard', () => {
    const input = new GamepadInput(), p = port();
    input.poll([pad({ 7: .52 }, [-.56, 0, 0, 0])], 'play', true, FRAME, p);
    expect(input.drive!.throttle).toBeCloseTo(.5, 6);
    expect(input.drive!.steer).toBeCloseTo(.5 ** 1.4, 6);
    input.keyboardUsed();
    input.poll([pad()], 'play', true, FRAME, p);
    expect(input.drive).toBeUndefined();
  });

  it('turns the wheel over time with steering linearity, both ways, and stops at the stick', () => {
    const input = new GamepadInput(), p = port();
    p.steerLinearity.and.returnValue(50);
    const frames = (axis: number, goal: number) => {
      let n = 0;
      do input.poll([pad({ 7: 1 }, [axis, 0, 0, 0])], 'play', true, FRAME, p); while (++n < 200 && Math.abs(input.drive!.steer - goal) > 1e-6);
      return n * FRAME;
    };
    expect(frames(-1, 1)).toBeCloseTo(.5, 1);
    expect(input.drive!.throttle).toBe(1);
    expect(frames(1, -1)).toBeCloseTo(1, 1);
    p.steerLinearity.and.returnValue(0);
    expect(frames(-1, 1)).toBe(FRAME);
  });

  it('holds and releases mapped keys, and never leaks a held button into a menu', () => {
    const input = new GamepadInput(), p = port();
    input.poll([pad({ 0: 1 })], 'play', true, FRAME, p);
    expect(p.key.calls.allArgs()).toEqual([['Space', true]]);
    input.poll([pad({ 0: 1 })], 'menu', false, FRAME, p);
    expect(p.key.calls.mostRecent().args).toEqual(['Space', false]);
    expect(p.confirm).not.toHaveBeenCalled();
    input.poll([pad()], 'menu', false, FRAME, p);
    input.poll([pad({ 0: 1 })], 'menu', false, FRAME, p);
    expect(p.confirm).toHaveBeenCalledTimes(1);
  });

  it('releases everything when the pad drops or the window loses focus', () => {
    const input = new GamepadInput(), p = port();
    input.poll([pad({ 2: 1, 7: 1 })], 'play', true, FRAME, p);
    input.poll([null], 'play', true, FRAME, p);
    expect(p.key.calls.mostRecent().args).toEqual(['ShiftLeft', false]);
    expect(input.drive).toBeUndefined();
    input.poll([pad({ 2: 1 })], 'off', false, FRAME, p);
    expect(p.key).toHaveBeenCalledTimes(2);
  });

  it('shifts gears with the switch triggers of a Nintendo pad', () => {
    const input = new GamepadInput(), p = port();
    input.poll([pad({ 7: 1 }, [0, 0, 0, 0], 'Nintendo Switch Pro Controller')], 'play', true, FRAME, p);
    expect(input.drive!.throttle).toBe(0);
    expect(p.key).toHaveBeenCalledOnceWith('KeyX', true);
    input.poll([pad({ 6: 1 }, [0, 0, 0, 0], 'Nintendo Switch Pro Controller')], 'play', true, FRAME, p);
    expect(p.key.calls.allArgs()).toContain(['KeyZ', true]);
  });

  it('puts nitro on R and the handbrake on L of a Nintendo pad, shared with the face buttons', () => {
    const input = new GamepadInput(), p = port(), id = 'Nintendo Switch Pro Controller';
    const poll = (down: Readonly<Record<number, number>>) => input.poll([pad(down, [0, 0, 0, 0], id)], 'play', true, FRAME, p);
    poll({ 5: 1 });
    expect(p.key.calls.mostRecent().args).toEqual(['ShiftLeft', true]);
    poll({});
    poll({ 4: 1 });
    expect(p.key.calls.mostRecent().args).toEqual(['Space', true]);
    poll({ 4: 1, 0: 1 });
    poll({ 4: 1 });
    expect(p.key.calls.allArgs()).not.toContain(['Space', false]);
    poll({});
    expect(p.key.calls.mostRecent().args).toEqual(['Space', false]);
  });

  it('gives a Nintendo pad analog pedals on the right stick, and the camera back on foot', () => {
    const input = new GamepadInput(), p = port(), id = 'Nintendo Switch Pro Controller';
    input.poll([pad({}, [0, 0, .8, -.56], id)], 'play', true, FRAME, p);
    expect(input.drive!.throttle).toBeCloseTo(.5, 6);
    expect(input.drive!.brake).toBe(0);
    expect(p.look).not.toHaveBeenCalled();
    input.poll([pad({}, [0, 0, 0, .56], id)], 'play', true, FRAME, p);
    expect(input.drive!.throttle).toBe(0);
    expect(input.drive!.brake).toBeCloseTo(.5, 6);
    p.inCar.and.returnValue(false);
    input.poll([pad({}, [0, 0, 0, .56], id)], 'play', true, FRAME, p);
    expect(input.drive!.brake).toBe(0);
    expect(p.look).toHaveBeenCalledTimes(1);
    p.inCar.and.returnValue(true);
    input.poll([pad({}, [0, 0, 0, -.56])], 'play', true, FRAME, p);
    expect(input.drive!.throttle).toBe(0);
    expect(p.look).toHaveBeenCalledTimes(2);
  });

  it('plays the remapped buttons and swaps them with the previous owner', () => {
    const saved = localStorage.getItem('game_pad_buttons');
    try {
      const controls = new ControlsService(), input = new GamepadInput(), p = port();
      controls.rebindPad('throttle', 0, 'standard');
      expect(controls.padLayouts().standard[7]).toBe('handbrake');
      expect(new ControlsService().padLayouts().standard[0]).toBe('throttle');
      p.buttons.and.callFake(kind => controls.padLayouts()[kind]);
      input.poll([pad({ 0: 1 })], 'play', true, FRAME, p);
      expect(input.drive!.throttle).toBe(1);
      expect(p.key).not.toHaveBeenCalled();
      controls.resetDefaults();
      expect(controls.padLayouts()).toEqual(PAD_DEFAULTS);
    } finally {
      if (saved === null) localStorage.removeItem('game_pad_buttons');
      else localStorage.setItem('game_pad_buttons', saved);
    }
  });

  it('hands the next press to a remap instead of the menu', () => {
    const input = new GamepadInput(), p = port(), taken = jasmine.createSpy('take');
    input.poll([pad({}, [0, .9, 0, 0])], 'menu', false, FRAME, p);
    input.capture = taken;
    input.poll([pad({ 0: 1 })], 'menu', false, FRAME, p);
    expect(taken).toHaveBeenCalledOnceWith(0, 'standard');
    expect(p.confirm).not.toHaveBeenCalled();
    expect(input.capture).toBeUndefined();
  });

  it('refuses a pad with an unknown layout once', () => {
    const input = new GamepadInput(), p = port(), odd = pad({ 0: 1 }, [0, 0, -1, -1], 'odd', '');
    input.poll([odd], 'play', true, FRAME, p);
    input.poll([odd], 'play', true, FRAME, p);
    expect(p.unsupported).toHaveBeenCalledTimes(1);
    expect(p.look).not.toHaveBeenCalled();
  });

  it('records analog ticks that replay to the same car, mixed with keyboard ticks', () => {
    const drive = () => new DriftRun(camposRoute(), 'kanjo', VEHICLE_SPECS.kanjo, { linearity: 0, saturation: 100 });
    const live = drive(), replayed = drive();
    let inputs = '';
    for (let i = 0; i < 240; i++) {
      const tick = i % 60 < 10 ? encodeKeys({ KeyW: true })
        : encodeKeys({ ShiftLeft: i > 100 }, false, { steer: Math.sin(i / 25) * .3, throttle: .63, brake: i > 200 ? .2 : 0 });
      live.tick(tick);
      inputs += tick;
    }
    const ticks = splitInputs(inputs);
    expect(ticks.length).toBe(240);
    for (const tick of ticks) replayed.tick(tick);
    expect(replayed.car.pos).toEqual(live.car.pos);
    expect(replayed.car.angle).toBe(live.car.angle);
    expect(live.controls.input.throttle).toBeCloseTo(.63, 1);
    expect(live.car.speed).toBeGreaterThan(3);
  });
});
