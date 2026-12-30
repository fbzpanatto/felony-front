import { computed, Injectable, signal } from '@angular/core';
import type { VirtualTransmission } from './audio/virtual-transmission';

/** The same readings for the dials inside the car, which the camera moves without Angular. */
export const engineDial: { rpm: number; redline: number; gear?: number } = { rpm: 0, redline: 0 };

/** What the instrument on the screen shows besides the engine, handed to the dash of the car. Shares go from 0 to 1. */
export interface DashReadings { health: number; nitro: number; spent: boolean; over: boolean; mph: boolean }
export const dashReadings: DashReadings = { health: 1, nitro: 1, spent: false, over: false, mph: false };
/** True while the car's own dash is in view, so the screen does not repeat it. */
export const dashInView = signal(false);

/** The dial's view of the powertrain the player is driving; `Powertrain` does the physics. */
@Injectable({ providedIn: 'root' })
export class PowertrainService {
  private readonly currentGear = signal<number | null>(null);
  private readonly currentRpm = signal(0);
  private readonly limit = signal(0);
  readonly gear = this.currentGear.asReadonly();
  readonly rpm = this.currentRpm.asReadonly();
  readonly redline = this.limit.asReadonly();
  /** Lamp of the handbrake: 0 off, 1 pulled, 2 pulled while the driver asks a stopped car to go. */
  readonly handbrake = signal(0);
  /** Life of the engine from 0 to 1, or undefined where it does not wear. */
  readonly life = signal<number | undefined>(undefined);
  /** The wheels are turning the engine past its redline. */
  readonly overrun = computed(() => this.life() !== undefined && this.currentRpm() > this.limit() * 1.02);

  show(transmission?: VirtualTransmission): void {
    const gear = transmission?.gear ?? null;
    this.currentGear.set(gear === null || gear < 0 ? gear : gear + 1);
    engineDial.rpm = transmission?.rpm ?? 0;
    engineDial.redline = transmission?.profile.redlineRpm ?? 0;
    engineDial.gear = transmission?.gear ?? undefined;
    this.currentRpm.set(Math.round(engineDial.rpm));
    this.limit.set(engineDial.redline);
  }
}
