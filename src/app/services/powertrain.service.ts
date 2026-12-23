import { Injectable, signal } from '@angular/core';
import type { VirtualTransmission } from './audio/virtual-transmission';

/** The same engine speed for the needle inside the car, which the camera moves without Angular. */
export const engineDial = { rpm: 0 };

/** The dial's view of the powertrain the player is driving; `Powertrain` does the physics. */
@Injectable({ providedIn: 'root' })
export class PowertrainService {
  private readonly currentGear = signal<number | null>(null);
  private readonly currentRpm = signal(0);
  private readonly limit = signal(0);
  readonly gear = this.currentGear.asReadonly();
  readonly rpm = this.currentRpm.asReadonly();
  readonly redline = this.limit.asReadonly();

  show(transmission?: VirtualTransmission): void {
    const gear = transmission?.gear ?? null;
    this.currentGear.set(gear === null || gear < 0 ? gear : gear + 1);
    engineDial.rpm = transmission?.rpm ?? 0;
    this.currentRpm.set(Math.round(engineDial.rpm));
    this.limit.set(transmission?.profile.redlineRpm ?? 0);
  }
}
