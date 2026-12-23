import { clamp } from '../../models/utils';
import type { ControlAction } from './controls.service';

export interface PadDrive { steer: number; throttle: number; brake: number }
/** `play` = driving buttons, `menu` = focus navigation, `off` = hands off. */
export type PadMode = 'play' | 'menu' | 'off';
export interface PadPort {
  key(code: string, pressed: boolean): void;
  bindings(): Readonly<Record<ControlAction, string>>;
  look(yaw: number, pitch: number): void;
  recenter(): void;
  inCar(): boolean;
  /** 0 = the wheel follows the stick at once, 100 = one second from centre to full lock. */
  steerLinearity(): number;
  navigate(dx: number, dy: number): void;
  confirm(): void;
  back(): void;
  unsupported(): void;
}

const STICK_DEAD = 0.12;
const TRIGGER_DEAD = 0.04;
const STEER_CURVE = 1.4;
const LOOK_YAW = 2.8;
const LOOK_PITCH = 1.6;
const REPEAT_FIRST = 0.4;
const REPEAT_NEXT = 0.14;
const MENU_STICK = 0.6;
const L2 = 6, R2 = 7;
// Nintendo triggers are plain switches: they shift gears, and in a car the right stick is the pedals.
const DIGITAL_TRIGGERS = /switch|pro controller|joy-con|057e/i;
const PLAY_BUTTONS: Readonly<Record<number, ControlAction>> = {
  0: 'handbrake', 1: 'horn', 2: 'nitro', 3: 'foot', 4: 'gearDown', 5: 'gearUp', 9: 'pause', 12: 'phone', 13: 'map',
};
const SWITCH_BUTTONS: typeof PLAY_BUTTONS = { ...PLAY_BUTTONS, 4: 'handbrake', 5: 'nitro', [L2]: 'gearDown', [R2]: 'gearUp' };

/** Radial dead zone rescaled to 0..1, so a resting stick reads exactly zero and movement starts without a jump. */
export function stick(x: number, y: number): { x: number; y: number } {
  const len = Math.hypot(x, y);
  if (len <= STICK_DEAD) return { x: 0, y: 0 };
  const scale = Math.min(1, (len - STICK_DEAD) / (1 - STICK_DEAD)) / len;
  return { x: x * scale, y: y * scale };
}

/** Vehicle steering is positive to the left. */
export function steering(axis: number): number {
  const v = stick(axis, 0).x;
  return v ? -Math.sign(v) * Math.abs(v) ** STEER_CURVE : 0;
}

export function trigger(value: number): number {
  return value <= TRIGGER_DEAD ? 0 : Math.min(1, (value - TRIGGER_DEAD) / (1 - TRIGGER_DEAD));
}

export class GamepadInput {
  /** Analog pedals and wheel, undefined while the keyboard is the device in use. */
  drive?: PadDrive;
  readonly move = { x: 0, y: 0 };
  active = false;
  private index = -1;
  private mode: PadMode = 'off';
  private pressed: boolean[] = [];
  private readonly held = new Map<number, string>();
  private repeat = 0;
  private moving = false;
  private readonly refused = new Set<string>();

  /** A real key press hands the car back to the keyboard. */
  keyboardUsed(): void {
    this.active = false;
  }

  poll(pads: readonly (Gamepad | null)[], mode: PadMode, driving: boolean, dt: number, port: PadPort): void {
    for (const pad of pads) {
      if (!pad?.connected) continue;
      if (pad.mapping !== 'standard') {
        // An unmapped pad rests its triggers at -1 and shuffles its axes: reading it would spin the camera.
        if (!this.refused.has(pad.id) && pad.buttons.some(b => b.pressed)) {
          this.refused.add(pad.id);
          port.unsupported();
        }
        continue;
      }
      if (!pad.buttons.some(b => b.pressed || b.value > TRIGGER_DEAD) && !pad.axes.some(a => Math.abs(a) > 0.3)) continue;
      this.index = pad.index;
      this.active = true;
    }
    const pad = this.active ? pads.find(p => p?.connected && p.index === this.index) : undefined;
    if (!pad || mode === 'off') {
      this.release(port);
      this.rest();
      // Buttons still down when the game takes over again must not fire.
      this.pressed = pad?.buttons.map(b => b.pressed) ?? [];
      this.mode = mode;
      if (!pad) this.active = false;
      return;
    }
    if (mode !== this.mode) this.release(port);
    this.mode = mode;

    const digital = DIGITAL_TRIGGERS.test(pad.id);
    const left = stick(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
    const stickPedals = digital && port.inCar();
    const pedals = stickPedals ? stick(0, pad.axes[3] ?? 0).y : 0;
    const wheel = steering(pad.axes[0] ?? 0), from = this.drive?.steer ?? 0, linearity = port.steerLinearity();
    const turn = 100 * dt / linearity;
    this.drive = {
      steer: linearity ? from + clamp(wheel - from, -turn, turn) : wheel,
      throttle: digital ? Math.max(0, -pedals) : trigger(pad.buttons[R2]?.value ?? 0),
      brake: digital ? Math.max(0, pedals) : trigger(pad.buttons[L2]?.value ?? 0),
    };
    this.move.x = driving ? left.x : 0;
    this.move.y = driving ? left.y : 0;
    if (mode === 'play') {
      const look = stick(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
      if (!stickPedals && (look.x || look.y)) port.look(look.x * LOOK_YAW * dt, look.y * LOOK_PITCH * dt);
    } else this.menuMove(pad, left, driving, dt, port);

    pad.buttons.forEach(({ pressed }, i) => {
      if (pressed === !!this.pressed[i]) return;
      this.pressed[i] = pressed;
      if (!pressed) {
        this.lift(i, port);
        return;
      }
      if (mode === 'play') {
        if (i === 11) port.recenter();
      } else if (i === 0) port.confirm();
      else if (i === 1) port.back();
      else if (i === 4 || i === 5) {
        port.key(i === 4 ? 'ArrowLeft' : 'ArrowRight', true);
        port.key(i === 4 ? 'ArrowLeft' : 'ArrowRight', false);
      }
      const action = mode === 'play' || i === 9 ? (digital ? SWITCH_BUTTONS : PLAY_BUTTONS)[i] : undefined;
      if (!action) return;
      const code = port.bindings()[action];
      this.held.set(i, code);
      port.key(code, true);
    });
  }

  private menuMove(pad: Gamepad, left: { x: number; y: number }, driving: boolean, dt: number, port: PadPort): void {
    const down = (i: number) => pad.buttons[i]?.pressed ? 1 : 0;
    let dx = down(15) - down(14), dy = down(13) - down(12);
    // With the phone open the left stick is still the steering wheel.
    if (!dx && !dy && !driving && Math.max(Math.abs(left.x), Math.abs(left.y)) > MENU_STICK) {
      if (Math.abs(left.x) > Math.abs(left.y)) dx = Math.sign(left.x);
      else dy = Math.sign(left.y);
    }
    if (!dx && !dy) {
      this.moving = false;
      return;
    }
    this.repeat -= dt;
    if (this.moving && this.repeat > 0) return;
    this.repeat = this.moving ? REPEAT_NEXT : REPEAT_FIRST;
    this.moving = true;
    port.navigate(dx, dx ? 0 : dy);
  }

  private lift(button: number, port: PadPort): void {
    const code = this.held.get(button);
    if (code === undefined) return;
    this.held.delete(button);
    // Two buttons may share an action: the key goes up with the last one.
    if (![...this.held.values()].includes(code)) port.key(code, false);
  }

  private release(port: PadPort): void {
    for (const button of [...this.held.keys()]) this.lift(button, port);
  }

  private rest(): void {
    this.drive = undefined;
    this.move.x = this.move.y = 0;
    this.moving = false;
  }
}

export const gamepad = new GamepadInput();
