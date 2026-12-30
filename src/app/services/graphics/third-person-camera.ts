import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { DRIFT } from '../../models/drift-modes/drift-modes';
import { angleDamp, wrapAngle } from '../../models/utils';

export const THIRD_PERSON_FAR = 220;
const MIN_DISTANCE_SCALE = 0.8;
/** Slide angles, rad, where the camera starts to move out and where it is all the way there. */
const SWAY_FROM = 0.1;
const SWAY_FULL = 0.6;
/** How fast it goes out, and how fast the camera turns with the car, per second. Each is eased twice, so it neither starts nor stops at once. */
const SWAY_RATE = 1.5;
const TURN_RATE = 3.5;
/** Share of that move the aim makes too, so the car itself drifts across the screen a little. */
const SWAY_AIM = 0.3;

export class ThirdPersonCamera extends PerspectiveCamera {
  private footYaw?: number;
  private carYaw = 0;
  private heading?: number;
  private pitch = 0;
  private distanceScale = 1;
  private sway = 0;
  private pulled = 0;
  private turned = 0;
  readonly aim = new Vector3();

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
    this.sway = this.pulled = 0;
  }

  follow(x: number, y: number, z: number, angle: number, onFoot: boolean, shake: Vector3, dt = 0, vx = 0, vz = 0): void {
    this.footYaw = onFoot ? this.footYaw ?? angle : undefined;
    const forward = vx * Math.sin(angle) + vz * Math.cos(angle);
    const target = forward > 3 ? Math.atan2(vx, vz) : angle;
    if (this.heading === undefined) this.turned = this.heading = target;
    this.turned = angleDamp(this.turned, target, TURN_RATE, dt);
    this.heading = angleDamp(this.heading, this.turned, TURN_RATE, dt);
    const slide = onFoot ? 0 : wrapAngle(angle - target);
    const out = DRIFT.sway * Math.sign(slide) * MathUtils.smoothstep(Math.abs(slide), SWAY_FROM, SWAY_FULL);
    this.pulled = MathUtils.damp(this.pulled, out, SWAY_RATE, dt);
    this.sway = MathUtils.damp(this.sway, this.pulled, SWAY_RATE, dt);
    const yaw = this.footYaw ?? this.heading + this.carYaw;
    const forwardX = Math.sin(yaw);
    const forwardZ = Math.cos(yaw);
    const baseDistance = onFoot ? 4.6 : 8;
    const baseHeight = onFoot ? 2.9 : 4.1;
    const radius = Math.hypot(baseDistance, baseHeight) * this.distanceScale;
    const elevation = Math.atan2(baseHeight, baseDistance) + this.pitch;
    const distance = radius * Math.cos(elevation);
    const lead = (onFoot ? 0.55 : 1.8) * Math.max(0, Math.cos(elevation));
    const asideX = -forwardZ * this.sway, asideZ = forwardX * this.sway;
    this.position.set(x - forwardX * distance + asideX, y + radius * Math.sin(elevation), z - forwardZ * distance + asideZ).add(shake);
    this.lookAt(this.aim.set(x + forwardX * lead + asideX * SWAY_AIM, y + 1.2, z + forwardZ * lead + asideZ * SWAY_AIM));
  }
}
