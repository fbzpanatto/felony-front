import { computed, signal } from '@angular/core';
import { clamp } from '../../models/utils';
import type { PadDrive } from './gamepad';

/** Wheel travel from lock to lock, in degrees. The widest one uses the whole screen. */
export const MOUSE_RANGES = [360, 540, 720, 900, 1080] as const;
export const MOUSE_DEAD_ZONES = [5, 10, 15, 20, 30] as const;
export interface MousePreference {
  readonly enabled: boolean;
  readonly range: typeof MOUSE_RANGES[number];
  /** Percent of each half of the screen, from the middle. 0 = off. */
  readonly deadZone: 0 | typeof MOUSE_DEAD_ZONES[number];
  readonly lines: boolean;
}
export const MOUSE_DEFAULT: MousePreference = { enabled: false, range: 900, deadZone: 10, lines: true };

/** The screen is the wheel: the middle is straight, and the travel sets how far towards the edge full lock sits. */
export class MouseSteering {
  /** Undefined while the mouse does not steer. */
  readonly preference = signal<MousePreference | undefined>(undefined);
  readonly captured = signal(false);
  /** Pointer across the screen: -1 left edge, 1 right edge. */
  readonly pointer = signal(0);
  readonly dead = computed(() => (this.preference()?.deadZone ?? 0) / 100);
  /** Where full lock sits, as a share of each half. */
  readonly full = computed(() => this.dead() + (1 - this.dead()) * (this.preference()?.range ?? 1080) / 1080);
  readonly turn = computed(() => {
    const pointer = this.pointer();
    return Math.sign(pointer) * Math.min(1, Math.max(0, Math.abs(pointer) - this.dead()) / (this.full() - this.dead())) || 0;
  });
  readonly angle = computed(() => this.turn() * (this.preference()?.range ?? 0) / 2);
  private readonly axes: PadDrive = { steer: 0, throttle: 0, brake: 0 };

  configure(preference: MousePreference | undefined, locked: boolean): void {
    if (this.preference() === preference && this.captured() === (!!preference && locked)) return;
    this.preference.set(preference);
    this.captured.set(!!preference && locked);
    this.center();
  }

  center(): void {
    this.pointer.set(0);
  }

  move(dx: number, width = window.innerWidth): void {
    if (!this.captured() || !Number.isFinite(dx) || width <= 0) return;
    this.pointer.set(clamp(this.pointer() + 2 * dx / width, -this.full(), this.full()));
  }

  drive(pad?: PadDrive): PadDrive | undefined {
    if (!this.captured()) return pad;
    // Screen X grows rightwards. Positive vehicle steering turns left.
    this.axes.steer = -this.turn() || 0;
    this.axes.throttle = pad?.throttle ?? 0;
    this.axes.brake = pad?.brake ?? 0;
    return this.axes;
  }
}

export const mouseSteering = new MouseSteering();
