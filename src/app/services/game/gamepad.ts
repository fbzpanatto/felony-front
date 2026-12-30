import { clamp } from '../../models/utils';
import type { ControlAction, PadKind, ButtonLayout } from './controls.service';

export interface PadDrive { steer: number; throttle: number; brake: number }
/** `play` = driving buttons, `menu` = focus navigation, `off` = hands off. */
export type PadMode = 'play' | 'menu' | 'off';
export interface PadPort {
  key(code: string, pressed: boolean): void;
  bindings(): Readonly<Record<ControlAction, string>>;
  buttons(kind: PadKind): ButtonLayout;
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
// Nintendo triggers are plain switches, so in a car the right stick is the pedals.
const DIGITAL_TRIGGERS = /switch|pro controller|joy-con|057e/i;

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
  /** The right stick outside of the drive, for the photo mode. */
  readonly sight = { x: 0, y: 0 };
  active = false;
  /** Takes the next button press for a remap instead of playing it. */
  capture?: (button: number, kind: PadKind) => void;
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
    const kind: PadKind = digital ? 'nintendo' : 'standard';
    const layout = port.buttons(kind);
    const analog = (action: ControlAction) => Math.max(0, ...pad.buttons.map((b, i) => layout[i] === action ? trigger(b.value) : 0));
    const left = stick(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
    const stickPedals = digital && port.inCar();
    const pedals = stickPedals ? stick(0, pad.axes[3] ?? 0).y : 0;
    const wheel = steering(pad.axes[0] ?? 0), from = this.drive?.steer ?? 0, linearity = port.steerLinearity();
    const turn = 100 * dt / linearity;
    this.drive = {
      steer: linearity ? from + clamp(wheel - from, -turn, turn) : wheel,
      throttle: Math.max(-pedals, analog('throttle')),
      brake: Math.max(pedals, analog('brake')),
    };
    this.move.x = driving ? left.x : 0;
    this.move.y = driving ? left.y : 0;
    if (mode === 'play') {
      const look = stick(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
      if (!stickPedals && (look.x || look.y)) port.look(look.x * LOOK_YAW * dt, look.y * LOOK_PITCH * dt);
    } else {
      Object.assign(this.sight, stick(pad.axes[2] ?? 0, pad.axes[3] ?? 0));
      this.menuMove(pad, left, driving, dt, port);
    }

    pad.buttons.forEach(({ pressed }, i) => {
      if (pressed === !!this.pressed[i]) return;
      this.pressed[i] = pressed;
      if (!pressed) {
        this.lift(i, port);
        return;
      }
      if (this.capture) {
        const take = this.capture;
        this.capture = undefined;
        take(i, kind);
        return;
      }
      const action = layout[i];
      if (mode === 'play') {
        if (i === 11 && !action) port.recenter();
      } else if (i === 0) port.confirm();
      else if (i === 1) port.back();
      else if (i === 4 || i === 5) {
        port.key(i === 4 ? 'ArrowLeft' : 'ArrowRight', true);
        port.key(i === 4 ? 'ArrowLeft' : 'ArrowRight', false);
      }
      if (!action || action === 'throttle' || action === 'brake') return;
      // In menus only pause acts, and never from a button that already navigates.
      if (mode !== 'play' && (action !== 'pause' || i < 2 || i > 11)) return;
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
    this.move.x = this.move.y = this.sight.x = this.sight.y = 0;
    this.moving = false;
  }
}

export const gamepad = new GamepadInput();
