import { signal } from '@angular/core';

export interface AtmosphereSettings {
  readonly twilight: number;
  readonly ridges: number;
}

export const ORIGINAL_ATMOSPHERE: AtmosphereSettings = { twilight: 0, ridges: 0 };
export const REFINED_ATMOSPHERE: AtmosphereSettings = { twilight: 44, ridges: 45 };
export const atmosphereSettings = signal(ORIGINAL_ATMOSPHERE);
