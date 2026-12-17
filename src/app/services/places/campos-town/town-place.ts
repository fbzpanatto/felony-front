import type * as THREE from 'three';
import { CAMPOS_TOP as TOP } from '../../../models/world-descriptor';
import type { TownStream } from './town-stream';

export class TownPlace {
  private stream?: TownStream;
  private pending?: Promise<TownStream>;
  private failed = false;

  constructor(private readonly scene: THREE.Scene, private readonly materials: Record<string, THREE.Material>) {}

  private load() {
    return this.pending ??= import('./town-stream')
      .then(({ TownStream }) => TownStream.create(this.scene, this.materials))
      .then(stream => this.stream = stream)
      .catch((error: unknown) => {
        this.failed = true;
        this.pending = undefined;
        console.warn('Campos load failed', error);
        throw error;
      });
  }

  async prepare(x: number, z: number) {
    const stream = await this.load();
    return stream.prepare(x,z);
  }

  get passengers() { return this.stream?.passengers; }

  at(x: number, z: number) {
    const world = this.stream?.world;
    return world?.covers(x,z) ? world : null;
  }

  get pursuit() { return this.stream?.pursuit; }

  pursuitAt(x: number, z: number) {
    // Hand over within the shared stretch of SP-123, away from the interchange.
    if (z > TOP.z + 12000 || !this.stream?.world.covers(x,z)) return;
    return this.stream.pursuit;
  }

  covered(i: number, j: number) { return this.stream?.covered(i,j) ?? false; }
  holds(x: number, z: number) { return this.stream?.holds(x,z) ?? false; }

  update(x: number, z: number) {
    if (this.stream) return this.stream.update(x,z);
    if (!this.pending && !this.failed && Math.abs(x-TOP.x) < 7500 && z-TOP.z > -6500 && z-TOP.z < 14500) {
      void this.load().catch(() => undefined);
    }
    return false;
  }
}
