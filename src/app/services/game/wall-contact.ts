import { Vector2 } from 'three';
import { CONFIG } from '../../models/constants';
import type { Vehicle } from '../../models/vehicle';
import type { WallSurface } from '../../models/vehicle-wall-response';

export interface BarrierContact {
  structural: boolean;
  readonly wall?: WallContact;
}

export class WallContact {
  private readonly normal = new Vector2();
  private readonly velocity = new Vector2();
  private approach = -Infinity;
  private left = false;
  private right = false;
  private pivot = 0;
  private lateral = 0;

  reset(v: Vehicle): void {
    this.velocity.copy(v.vel);
    this.approach = -Infinity;
    this.left = this.right = false;
  }

  add(n: Vector2, along: number, lateral = 0): void {
    const approach = -this.velocity.dot(n);
    if (approach > 0) {
      const slide = n.cross(this.velocity);
      this.left ||= slide < -1e-6;
      this.right ||= slide > 1e-6;
    }
    if (approach < this.approach) return;
    this.approach = approach;
    this.normal.copy(n);
    this.pivot = along;
    this.lateral = lateral;
  }

  resolve(v: Vehicle, dt: number, surface: WallSurface = CONFIG.WALL_SURFACES.solid): number {
    const n = this.normal;
    v.wallNormal.copy(n);
    // Opposing slide directions leave no way forward into an inside corner.
    if (CONFIG.WALL_SLIDE && this.left && this.right) v.vel.copy(n).multiplyScalar(-this.approach);
    const angle = v.angle;
    const impact = v.resolveWorldCollision(n, dt, CONFIG.WALL_SLIDE ? surface : undefined);
    if (v.angle !== angle) {
      // Keep the touching probe on its plane as the body rotates.
      const dx = Math.sin(angle) - Math.sin(v.angle), dz = Math.cos(angle) - Math.cos(v.angle);
      const shift = this.pivot * (dx * n.x + dz * n.y) + this.lateral * (dz * n.x - dx * n.y);
      v.pos.addScaledVector(n, shift);
    }
    return impact;
  }
}
