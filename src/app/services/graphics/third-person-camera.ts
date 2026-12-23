import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { angleDamp } from '../../models/utils';

export const THIRD_PERSON_FAR = 220;
const MIN_DISTANCE_SCALE = 0.8;

export class ThirdPersonCamera extends PerspectiveCamera {
  private footYaw?: number;
  private carYaw = 0;
  private heading?: number;
  private pitch = 0;
  private distanceScale = 1;

  constructor(aspect: number) {
    super(65, aspect, 0.25, THIRD_PERSON_FAR);
  }

  orbit(yaw: number, pitch = 0): void {
    if (this.footYaw !== undefined) this.footYaw -= yaw;
    else this.carYaw -= yaw;
    this.pitch = MathUtils.clamp(this.pitch + pitch, -0.35, 1);
  }

  zoomBy(factor: number): void {
    this.distanceScale = MathUtils.clamp(this.distanceScale * factor, MIN_DISTANCE_SCALE, 3);
  }

  resetOrbit(): void {
    this.footYaw = undefined;
    this.heading = undefined;
    this.carYaw = 0;
    this.pitch = 0;
    this.distanceScale = 1;
  }

  follow(x: number, y: number, z: number, angle: number, onFoot: boolean, shake: Vector3, dt = 0, vx = 0, vz = 0): void {
    this.footYaw = onFoot ? this.footYaw ?? angle : undefined;
    const forward = vx * Math.sin(angle) + vz * Math.cos(angle);
    const target = forward > 3 ? Math.atan2(vx, vz) : angle;
    this.heading = this.heading === undefined ? target : angleDamp(this.heading, target, 3, dt);
    const yaw = this.footYaw ?? this.heading + this.carYaw;
    const forwardX = Math.sin(yaw);
    const forwardZ = Math.cos(yaw);
    const baseDistance = onFoot ? 4.6 : 8;
    const baseHeight = onFoot ? 2.9 : 4.1;
    const radius = Math.hypot(baseDistance, baseHeight) * this.distanceScale;
    const elevation = Math.atan2(baseHeight, baseDistance) + this.pitch;
    const distance = radius * Math.cos(elevation);
    const lead = (onFoot ? 0.55 : 1.8) * Math.max(0, Math.cos(elevation));
    this.position.set(x - forwardX * distance, y + radius * Math.sin(elevation), z - forwardZ * distance).add(shake);
    this.lookAt(x + forwardX * lead, y + 1.2, z + forwardZ * lead);
  }
}
