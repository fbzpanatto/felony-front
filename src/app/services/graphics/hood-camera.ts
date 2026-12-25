import { Euler, MathUtils, Mesh, Object3D, PerspectiveCamera, Quaternion, Raycaster, Vector3 } from 'three';
import type { Vehicle } from '../../models/vehicle';
import { angleDamp, clamp, wrapAngle } from '../../models/utils';
import { THIRD_PERSON_FAR } from './third-person-camera';

export type HoodCar = Pick<Vehicle, 'mesh' | 'body' | 'chassisPivot' | 'spec'>;

/** Eye height over the road as a share of the roof, capped for trucks and buses (m). */
const EYE = 0.8;
const EYE_MAX = 2.2;
const GLASS_GAP = 0.32;
const TILT = 0.03;
const FOV = 66;
const FOV_FAST = 8;
const FOV_NITRO = 3;
const FAST = 55;
/** The view trails sharp steering by about this much (rad) and catches up faster beyond it. */
const TURN_LAG = 0.15;
const SLIP_LOOK = 0.2;
const LOOK_MAX = 0.14;
const FREE_LOOK = 1.5;
const FREE_LOOK_HOLD = 1.2;

export class HoodCamera extends PerspectiveCamera {
  private readonly seats = new WeakMap<Object3D, Vector3>();
  protected readonly still = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly ray = new Raycaster();
  private readonly turn = new Quaternion();
  private readonly scaled = new Vector3();
  private readonly pose = new Euler(0, 0, 0, 'YXZ');
  private fresh = true;
  private yaw = 0;
  private pitch = 0;
  private roll = 0;
  private lead = 0;
  private lookYaw = 0;
  private lookPitch = 0;
  private lookIdle = 0;

  constructor(aspect: number) {
    super(FOV, aspect, 0.15, THIRD_PERSON_FAR);
    this.rotation.order = 'YXZ';
  }

  orbit(yaw: number, pitch = 0): void {
    this.lookYaw = clamp(this.lookYaw - yaw, -FREE_LOOK, FREE_LOOK);
    this.lookPitch = clamp(this.lookPitch - pitch, -0.4, 0.6);
    this.lookIdle = 0;
  }

  resetOrbit(): void {
    this.lookYaw = this.lookPitch = 0;
  }

  /** The next frame starts settled on the car instead of easing in from an old pose. */
  settle(): void {
    this.fresh = true;
    this.resetOrbit();
  }

  /** The eye is bolted to the body, so the hood holds still on screen; only the gaze is eased. */
  follow(car: HoodCar, vx: number, vz: number, dt: number, nitro: boolean): void {
    const anchor = car.chassisPivot ?? car.body;
    const seat = this.seatOf(car, anchor);
    anchor.updateWorldMatrix(true, false);
    car.mesh.matrixWorld.decompose(this.position, this.turn, this.scaled);
    const { x: pitch, y: yaw, z: roll } = this.pose.setFromQuaternion(this.turn);
    const snap = this.fresh || dt > 0.25;
    this.fresh = false;
    if (snap) {
      this.yaw = yaw;
      this.pitch = pitch;
      this.roll = roll;
      this.lead = 0;
    }

    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const forward = vx * sin + vz * cos;
    const slip = forward > 3 ? Math.atan2(vx * cos - vz * sin, forward) : 0;
    this.lead += (clamp(slip * SLIP_LOOK, -LOOK_MAX, LOOK_MAX) - this.lead) * (1 - Math.exp(-1.5 * dt));
    const behind = wrapAngle(yaw - this.yaw) / TURN_LAG;
    this.yaw = angleDamp(this.yaw, yaw, 4.5 * (1 + behind * behind), dt);
    this.pitch = angleDamp(this.pitch, pitch, 2.5, dt);
    this.roll = angleDamp(this.roll, roll, 2, dt);

    this.lookIdle += dt;
    if (this.lookIdle > FREE_LOOK_HOLD && forward > 3) {
      const back = Math.exp(-3 * dt);
      this.lookYaw *= back;
      this.lookPitch *= back;
    }

    this.position.copy(seat).applyMatrix4(anchor.matrixWorld);
    this.rotation.set(this.lookPitch - this.pitch - TILT, this.yaw + Math.PI + this.lead + this.lookYaw, -this.roll);
    this.widen(Math.min(1, Math.hypot(vx, vz) / FAST), nitro, snap ? Infinity : dt);
  }

  private widen(pace: number, nitro: boolean, dt: number): void {
    const fov = this.still.matches ? FOV : FOV + FOV_FAST * MathUtils.smoothstep(pace, 0, 1) + (nitro ? FOV_NITRO : 0);
    const next = this.fov + (fov - this.fov) * (1 - Math.exp(-1.5 * dt));
    if (Math.abs(next - this.fov) < 0.005) return;
    this.fov = next;
    this.updateProjectionMatrix();
  }

  /** Rays from ahead at eye height find the windscreen, or the flat face of a bus, on any body. */
  private seatOf(car: HoodCar, anchor: Object3D): Vector3 {
    const known = this.seats.get(car.mesh);
    if (known) return known;
    const { hgt, len, wid } = car.spec;
    const eye = Math.min(hgt * EYE, EYE_MAX);
    car.mesh.updateWorldMatrix(true, true);
    const parts: Mesh[] = [];
    car.body.traverseVisible(part => { if (part instanceof Mesh) parts.push(part); });
    let glass = -Infinity;
    for (const x of [-0.2 * wid, 0, 0.2 * wid]) {
      this.ray.ray.origin.set(x, eye, len).applyMatrix4(car.mesh.matrixWorld);
      this.ray.ray.direction.set(0, 0, -1).transformDirection(car.mesh.matrixWorld);
      const hit = this.ray.intersectObjects(parts, false)[0];
      if (hit) glass = Math.max(glass, car.mesh.worldToLocal(hit.point).z);
    }
    const found = glass > -len / 2;
    const seat = new Vector3(0, eye, (found ? glass : len * 0.1) + GLASS_GAP);
    anchor.worldToLocal(car.mesh.localToWorld(seat));
    if (found) this.seats.set(car.mesh, seat);
    return seat;
  }
}
