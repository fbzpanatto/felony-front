import { computed, signal } from '@angular/core';
import { clamp } from '../../models/utils';
import type { PadDrive } from './gamepad';

export const MOUSE_RANGES = [360, 540, 720, 900, 1080] as const;
export type MouseRange = 0 | typeof MOUSE_RANGES[number];

export class MouseSteering {
  readonly range = signal<MouseRange>(0);
  readonly captured = signal(false);
  readonly angle = signal(0);
  readonly position = computed(() => this.range() ? 2 * this.angle() / this.range() : 0);
  private readonly axes: PadDrive = { steer: 0, throttle: 0, brake: 0 };

  configure(range: MouseRange, locked: boolean): void {
    if (this.range() === range && this.captured() === (!!range && locked)) return;
    this.range.set(range);
    this.captured.set(!!range && locked);
    this.center();
  }

  center(): void {
    this.angle.set(0);
  }

  move(dx: number): void {
    if (!this.captured() || !Number.isFinite(dx)) return;
    const lock = this.range() / 2;
    this.angle.set(clamp(this.angle() + dx, -lock, lock));
  }

  drive(pad?: PadDrive): PadDrive | undefined {
    if (!this.captured()) return pad;
    // Screen X grows rightwards. Positive vehicle steering turns left.
    this.axes.steer = -this.position() || 0;
    this.axes.throttle = pad?.throttle ?? 0;
    this.axes.brake = pad?.brake ?? 0;
    return this.axes;
  }
}

export const mouseSteering = new MouseSteering();
