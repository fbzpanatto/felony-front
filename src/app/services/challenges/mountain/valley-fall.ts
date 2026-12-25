import { MathUtils, Quaternion, Vector3, type Camera, type Object3D } from 'three';
import type { Vehicle } from '../../../models/vehicle';
import type { RailSite } from './rail-damage';

const GRAVITY = 9.81;
const STEP = 1 / 120;
const BOUNCE = .18;
const GRIP = .55;
const SHOWN_FOR = 4.6;
const LAUNCH = 2.4;
const TRAIL = 11;

/** Tumble of a car that broke the rail. Drawn only: the run already ended, so the server never needs it. */
export class ValleyFall {
  private readonly centre = new Vector3();
  private readonly velocity = new Vector3();
  private readonly spin = new Vector3();
  private readonly turn = new Quaternion();
  private readonly half: Vector3;
  private readonly corners: Vector3[] = [];
  private readonly gyration: number;
  private readonly normal = new Vector3();
  private readonly arm = new Vector3();
  private readonly point = new Vector3();
  private readonly push = new Vector3();
  private readonly torque = new Vector3();
  private readonly step = new Quaternion();
  private readonly eye = new Vector3();
  private readonly gaze = new Vector3();
  private watching = false;
  private time = 0;
  private rest = 0;

  constructor(car: Vehicle, speed: { x: number; z: number }, private readonly site: RailSite,
    private readonly ground: (x: number, z: number) => number, private loose?: Object3D) {
    const { wid, hgt, len } = car.spec;
    this.half = new Vector3(wid / 2, hgt / 2, len / 2);
    this.gyration = (len * len + hgt * hgt) / 12;
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) this.corners.push(this.half.clone().multiply(new Vector3(x, y, z)));
    this.turn.setFromAxisAngle(new Vector3(0, 1, 0), car.angle);
    this.centre.set(car.pos.x, car.roadY + this.half.y + .15, car.pos.y);
    this.velocity.set(speed.x * .82, LAUNCH, speed.z * .82);
    // The rail catches the wheels, so the roof goes over it first.
    this.spin.set(site.outZ, 0, -site.outX).multiplyScalar(1.3);
  }

  get over(): boolean { return this.time > SHOWN_FOR || this.rest > .5; }
  get x(): number { return this.centre.x; }
  get y(): number { return this.centre.y - this.half.y; }
  get z(): number { return this.centre.z; }
  get speed(): number { return this.velocity.length(); }

  /** Returns the hardest ground hit of the frame, m/s. */
  advance(dt: number): number {
    let hardest = 0;
    this.time += dt;
    for (let left = Math.min(dt, .1); left > 1e-6; left -= STEP) hardest = Math.max(hardest, this.tick(Math.min(left, STEP)));
    this.rest = this.time > 1.5 && this.speed < 1.5 ? this.rest + dt : 0;
    if (this.loose) this.toss(this.loose, dt);
    return hardest;
  }

  /** The dials keep reading the car: its speed falls with the tumble. */
  drive(car: Vehicle): void {
    car.vel.set(this.velocity.x, this.velocity.z);
    car.speed = car.groundSpeed();
    car.lateral = 0;
    car.drifting = false;
  }

  place(mesh: Object3D): void {
    mesh.quaternion.copy(this.turn);
    mesh.position.set(0, -this.half.y, 0).applyQuaternion(this.turn).add(this.centre);
  }

  /** The camera leaves through the hole and trails the car from above. */
  watch(camera: Camera, dt: number, origin: { x: number; z: number }): void {
    const { site, eye, gaze } = this;
    this.point.set(this.centre.x - origin.x, this.centre.y, this.centre.z - origin.z);
    if (!this.watching) {
      this.watching = true;
      eye.copy(camera.position);
      gaze.copy(this.point);
    }
    const along = Math.max(0, 1 - TRAIL / Math.hypot(this.centre.x - site.x, this.centre.z - site.z));
    const x = MathUtils.lerp(site.x + site.outX * .6, this.centre.x, along), z = MathUtils.lerp(site.z + site.outZ * .6, this.centre.z, along);
    const y = Math.max(MathUtils.lerp(site.y, this.centre.y, along), this.ground(x, z)) + 3.2;
    this.push.set(x - origin.x, y, z - origin.z);
    eye.lerp(this.push, 1 - Math.exp(-4 * dt));
    gaze.lerp(this.point, 1 - Math.exp(-7 * dt));
    camera.position.copy(eye);
    camera.lookAt(gaze);
    camera.updateMatrixWorld();
  }

  private tick(dt: number): number {
    const { centre, velocity, spin, turn, arm, point } = this;
    velocity.y -= GRAVITY * dt;
    centre.addScaledVector(velocity, dt);
    const rate = spin.length();
    if (rate > 1e-4) turn.premultiply(this.step.setFromAxisAngle(point.copy(spin).divideScalar(rate), rate * dt)).normalize();
    spin.multiplyScalar(Math.exp(-.35 * dt));
    let hardest = 0, sunk = 0;
    for (const corner of this.corners) {
      arm.copy(corner).applyQuaternion(turn);
      const x = centre.x + arm.x, z = centre.z + arm.z;
      const depth = this.ground(x, z) - centre.y - arm.y;
      if (!(depth > 0)) continue;
      sunk = Math.max(sunk, depth);
      this.slope(x, z);
      hardest = Math.max(hardest, this.strike());
    }
    centre.y += sunk * .4;
    return hardest;
  }

  private slope(x: number, z: number): void {
    const { ground, normal } = this;
    normal.set(ground(x - .8, z) - ground(x + .8, z), 1.6, ground(x, z - .8) - ground(x, z + .8)).normalize();
  }

  private strike(): number {
    const { normal, arm, point, push } = this;
    point.crossVectors(this.spin, arm).add(this.velocity);
    const into = -point.dot(normal);
    if (into <= 0) return 0;
    const lift = (1 + BOUNCE) * into / this.weight(normal);
    point.addScaledVector(normal, into);
    const slide = point.length();
    this.kick(push.copy(normal), lift);
    if (slide > 1e-3) {
      push.copy(point).divideScalar(-slide);
      this.kick(push, Math.min(GRIP * lift, slide / this.weight(push)));
    }
    return into;
  }

  private weight(axis: Vector3): number {
    const { arm } = this;
    const lever = arm.lengthSq() - arm.dot(axis) ** 2;
    return 1 + lever / this.gyration;
  }

  private kick(axis: Vector3, amount: number): void {
    this.velocity.addScaledVector(axis, amount);
    this.spin.addScaledVector(this.torque.crossVectors(this.arm, axis), amount / this.gyration);
  }

  private toss(piece: Object3D, dt: number): void {
    const t = this.time;
    piece.position.x += this.site.outX * 9 * dt;
    piece.position.z += this.site.outZ * 9 * dt;
    piece.position.y += (4.2 - GRAVITY * t) * dt;
    piece.rotation.x += 3.1 * dt;
    piece.rotation.y += 4.3 * dt;
    const ground = this.ground(piece.position.x, piece.position.z);
    if (t < .3 || piece.position.y > ground) return;
    piece.position.y = ground + .1;
    piece.quaternion.setFromAxisAngle(this.push.set(this.site.outZ, 0, -this.site.outX), 1.4);
    this.loose = undefined;
  }
}
