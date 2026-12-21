import type { Camera, Scene } from 'three';
import { loadPassengers, PassengerBatch } from '../places/campos-town/passenger-batch';
import { Crowd } from './crowd';
import type { Sidewalks } from './sidewalks';

export class Pedestrians {
  private readonly crowd = new Crowd();
  private batch?: PassengerBatch;
  private time = 0;

  async prepare(scene: Scene): Promise<void> {
    if (this.batch) return;
    try {
      const batch = new PassengerBatch(await loadPassengers());
      batch.mesh.name = 'Pedestres';
      batch.mesh.frustumCulled = false;
      scene.add(batch.mesh);
      this.batch = batch;
    } catch (error) {
      console.warn('Pedestrian models unavailable', error);
    }
  }

  hide(): void {
    if (this.batch) this.batch.mesh.visible = false;
  }

  reset(): void {
    this.hide();
    this.crowd.clear();
  }

  update(paths: Sidewalks | undefined, camera: Camera, x: number, z: number, dt: number, initial = false): void {
    const batch = this.batch;
    if (!batch) return;
    if (!paths || !batch.mesh.parent) return this.reset();
    this.time += dt;
    this.crowd.update(paths, camera, batch.mesh.parent.position, x, z, dt, initial);
    batch.begin(x, 0, z);
    for (const p of this.crowd.walkers) {
      if (this.crowd.visible(p)) batch.add(p.id, p.x, p.y, p.z, p.yaw, this.time, p.travel, -1, p.motion);
    }
    batch.finish();
  }
}
