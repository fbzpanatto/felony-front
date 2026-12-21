import type { MeshStandardMaterial } from 'three';
import type { Vehicle } from '../../models/vehicle';
import { IncomingHeadlights, IncomingLightUniforms } from './incoming-headlights';
import { collectVehicleLights } from './rail-headlights';

class Receiver {
  readonly lights = new IncomingLightUniforms();
  readonly beams = new IncomingHeadlights();
  readonly paint = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  readonly glass = new Map<MeshStandardMaterial, MeshStandardMaterial>();
}

// Three uploads shared material uniforms once. Concurrent receivers need independent beam lists.
export class TrafficReflections {
  private readonly slots: Receiver[] = [];
  private readonly unlit = new Receiver();
  private used = 0;

  select(car?: Vehicle): Receiver {
    // Zero incoming beams keep the same program when a headlight enters range.
    if (!car) return this.unlit;
    const slot = this.slots[this.used] ??= new Receiver();
    collectVehicleLights(car.mesh.position, car.halfLen, slot.beams);
    if (!slot.beams.count) return this.unlit;
    slot.lights.update(slot.beams);
    this.used++;
    return slot;
  }

  reset(): void {
    this.used = 0;
  }

  dispose(): void {
    for (const slot of [this.unlit, ...this.slots]) {
      for (const material of slot.paint.values()) material.dispose();
      for (const material of slot.glass.values()) material.dispose();
      slot.paint.clear();
      slot.glass.clear();
    }
    this.slots.length = this.used = 0;
  }
}
