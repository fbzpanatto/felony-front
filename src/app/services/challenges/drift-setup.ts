import { computed, signal } from '@angular/core';
import type { VehicleType } from '../../models/types';
import { driftBuild, driftCars, empty, type Attribute } from './drift-build';
export { driftCars, driftStats } from './drift-build';

export class DriftSetup {
  readonly car = signal<VehicleType>('bavarian');
  readonly levels = signal(empty);
  readonly remaining = computed(() => this.budget() - Object.values(this.levels()).reduce((a, b) => a + b, 0));
  readonly build = computed(() => driftBuild(this.car(), this.levels()));

  constructor(readonly budget: () => number, readonly vehicles = driftCars) {
    if (!vehicles.some(car => car.id === this.car())) this.select(vehicles[0].id);
  }

  select(id: string): void {
    const entry = this.vehicles.find(car => car.id === id);
    if (entry) this.car.set(entry.id);
  }

  allocate(key: Attribute, value: number): void {
    if (!Number.isSafeInteger(value)) return;
    const level = Math.max(0, Math.min(value, this.levels()[key] + this.remaining()));
    this.levels.update(previous => ({ ...previous, [key]: level }));
  }

  stock(): void {
    this.levels.set(empty);
  }
}
