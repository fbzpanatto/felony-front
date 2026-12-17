import { Injectable, signal } from '@angular/core';
import { vehicleAudio } from '../../../../public/pvae/vehicle-audio.js';
import { clamp } from '../../models/utils';
import type { ProceduralEngineTelemetry } from './procedural-engine';
import { VirtualTransmission } from './virtual-transmission';

@Injectable({ providedIn: 'root' })
export class EngineInstruments {
  private transmission?: VirtualTransmission;
  private id = '';
  private time = 0;
  private readonly currentGear = signal<number | null>(null);
  readonly gear = this.currentGear.asReadonly();
  private readonly currentRpm = signal(0);
  private readonly limit = signal(0);
  readonly rpm = this.currentRpm.asReadonly();
  readonly redline = this.limit.asReadonly();

  reset(): void {
    this.transmission = undefined;
    this.currentGear.set(null);
    this.currentRpm.set(0);
    this.limit.set(0);
  }

  update(sample: ProceduralEngineTelemetry): void {
    const { vehicle, speed, simulationSeconds, forwardSpeedScale } = sample;
    const profile = vehicleAudio[vehicle].transmission;
    if (!Number.isFinite(speed) || !Number.isFinite(simulationSeconds) || !Number.isFinite(sample.throttle)
      || !Number.isFinite(sample.brake) || !Number.isFinite(forwardSpeedScale) || forwardSpeedScale <= 0) {
      this.reset();
      sample.rpm = sample.load = 0;
      return;
    }
    if (!this.transmission || this.id !== sample.id || this.transmission.profile !== profile
      || simulationSeconds < this.time || simulationSeconds - this.time > 0.5) {
      this.transmission = new VirtualTransmission(profile);
      this.id = sample.id;
      this.time = simulationSeconds;
      this.limit.set(profile.redlineRpm);
    }
    const throttle = clamp(sample.throttle, 0, 1);
    const reverse = sample.braking ? 0 : clamp(sample.brake, 0, 1);
    this.transmission.update(speed, throttle, Math.max(throttle, reverse), reverse > 0,
      simulationSeconds - this.time, forwardSpeedScale);
    this.time = simulationSeconds;
    sample.rpm = this.transmission.rpm;
    sample.load = this.transmission.load;
    const gear = this.transmission.gear;
    this.currentGear.set(gear === null || gear < 0 ? gear : gear + 1);
    this.currentRpm.set(Math.round(sample.rpm));
  }
}
