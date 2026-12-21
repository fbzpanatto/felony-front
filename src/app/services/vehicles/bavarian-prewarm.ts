import { Mesh, MeshStandardMaterial, type Texture } from 'three';
import { BAVARIAN_SPECIAL } from '../../models/vehicle-paints';
import type { Vehicle } from '../../models/vehicle';
import type { GraphicsService } from '../graphics.service';

export class BavarianPrewarm {
  private atlas?: Texture;
  private livery?: Texture;
  private request?: () => boolean;

  reset(): void {
    this.atlas = this.livery = undefined;
    this.request = undefined;
  }

  capture(car: Vehicle): Texture | undefined {
    if (car.type !== 'bavarian') return;
    const body = car.body.getObjectByName('body');
    if (!(body instanceof Mesh) || !(body.material instanceof MeshStandardMaterial)) return;
    const map = body.material.map;
    if (!map) return;
    if (car.color !== BAVARIAN_SPECIAL) {
      this.atlas = map;
      return;
    }
    if (!this.atlas || this.atlas === map) return;
    this.livery = map;
    return this.atlas;
  }

  approach(graphics: Pick<GraphicsService, 'prewarmTrafficTextures'>): void {
    const texture = this.livery;
    if (!texture || this.request) return;
    const current = (): boolean => this.request === current;
    this.request = current;
    void graphics.prewarmTrafficTextures(texture, current);
  }
}
