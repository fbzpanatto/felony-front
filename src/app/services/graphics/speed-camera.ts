import { MathUtils, Vector3, type PerspectiveCamera } from 'three';
import { clamp } from '../../models/utils';
import { feel } from '../game/speed-feel';
import type { SpeedSense } from './speed-sense';
import { lessMotion } from './less-motion';

/** What each slider does at 100%. Angles in degrees, distances in metres. */
const WIDEN = 15, WIDEN_NITRO = 5;
const PULL = 1.2, LAUNCH = 1.7, LAUNCH_NITRO = 1.1, BRAKE = 1.9;
const LOWER = 1.05;
const LEAN = 3.6;
/** Pull that counts as a full launch, brake and bend, m/s². */
const FULL = { launch: 7, brake: 11, bend: 13 };
/** Tremor of each cause, degrees. */
const TREMOR = { speed: .1, launch: .3, brake: .34, hit: 1.1, gear: .5 };
const SHIFT_FADE = 9, NOD = .45;
/** Kick of one knock on the limiter, degrees, and how much of it is gone when the next one comes. */
const KNOCK = .55, KNOCK_FADE = 2.2;
/** Turns each kick away from the last one, so they never fall into a line. */
const GOLDEN = 2.39996;
/** Throw of the head per m/s of blow, how hard it is pulled back and how fast that dies. */
const THROW = .42, STIFF = 95, DAMP = 9.5, REACH = 1.15;
const ROLL = 1.15, ROLL_MAX = 9;

const damp = MathUtils.damp;

/** A head in the seat: metres it travels per metre of throw, inside and over the hood, and degrees it turns per metre. */
const SEAT_MOVE = { inside: .13, hood: .3 }, SEAT_NOD = 9, SEAT_TURN = 7, SEAT_TILT = .55;
/** Bow of the head under a full brake, launch and bend, degrees, and its slide in metres. */
const BOW = { brake: 2.1, launch: 1.5, bend: 2.4 }, SLIDE = .035;

/** Uneven waves that never repeat together: a clean sine reads as a machine, not as a road. */
const tremor = (time: number, seed: number) =>
  .5 * Math.sin(time * 71 + seed) + .32 * Math.sin(time * 113 + seed * 2.3) + .18 * Math.sin(time * 173 + seed * 4.1);

/** Moves the chase camera with the forces on the car. Runs after the camera has taken its calm place behind it. */
export class SpeedCamera {
  private clock = 0;
  private widen = 0;
  private back = 0;
  private lower = 0;
  private lean = 0;
  private gear = 0;
  private hit = 0;
  private revs = 0;
  private knocks = 0;
  /** Offset of the thrown head and its speed, world metres. */
  private readonly thrown = new Vector3();
  private readonly fling = new Vector3();
  private tilt = 0;
  private tiltRate = 0;
  private base?: number;
  private readonly side = new Vector3();
  private readonly look = new Vector3();

  settle(): void {
    this.widen = this.back = this.lower = this.lean = this.gear = this.hit = this.revs = this.tilt = this.tiltRate = 0;
    this.thrown.setScalar(0);
    this.fling.setScalar(0);
  }

  /** `aim` is the point the camera looks at; `rattle` is how hard the last blows still shake the car. */
  move(camera: PerspectiveCamera, aim: Vector3, sense: SpeedSense, rattle: number, dt: number): void {
    const f = feel(), base = this.base ??= camera.fov;
    const { ahead, aside, nitro, pace, driving } = sense;
    this.clock += dt;
    const push = clamp(ahead / FULL.launch, 0, 1.3), stop = clamp(-ahead / FULL.brake, 0, 1.3);

    this.widen = damp(this.widen, f.fov * (WIDEN * pace + WIDEN_NITRO * nitro), 2.6, dt);
    const back = f.pull * PULL * pace + f.launch * (LAUNCH * push + LAUNCH_NITRO * nitro) - f.brake * BRAKE * stop;
    this.back = damp(this.back, back, back < this.back ? 4.2 : 3, dt);
    this.lower = damp(this.lower, driving ? f.low * LOWER : 0, 2, dt);
    this.lean = damp(this.lean, f.lean * LEAN * clamp(aside / FULL.bend, -1, 1), 3, dt);

    this.look.subVectors(aim, camera.position);
    const reach = Math.max(1, Math.hypot(this.look.x, this.look.z)), nearest = .35 * reach;
    // Never closer than about two thirds of the usual distance, or the camera ends up on top of the car.
    const gap = Math.max(-nearest, this.back) / reach;
    camera.position.x -= this.look.x * gap;
    camera.position.z -= this.look.z * gap;
    camera.position.y = Math.max(aim.y + .5, camera.position.y - this.lower);

    this.throwHead(sense, f.jolt, dt);
    camera.position.add(this.thrown);
    camera.position.y = Math.max(aim.y + .3, camera.position.y);
    camera.lookAt(this.look.copy(aim).addScaledVector(this.thrown, .35));

    this.gear = sense.shift || this.gear * Math.exp(-SHIFT_FADE * dt);
    this.hit = Math.max(this.hit * Math.exp(-5 * dt), Math.min(1.4, rattle));
    const shake = lessMotion.matches ? 0
      : f.shakeSpeed * TREMOR.speed * pace * pace
        + f.shakeLaunch * TREMOR.launch * Math.min(1, push * push + .55 * nitro)
        + f.shakeBrake * TREMOR.brake * stop * stop
        + f.shakeGear * TREMOR.gear * Math.abs(this.gear)
        + f.shakeHit * TREMOR.hit * this.hit;
    const t = this.clock, angle = MathUtils.DEG2RAD * shake;
    camera.rotateX(angle * tremor(t, 1.3) - (lessMotion.matches ? 0 : MathUtils.DEG2RAD * f.shakeGear * NOD * this.gear));
    camera.rotateY(angle * .8 * tremor(t, 5.7));
    camera.rotateZ(MathUtils.DEG2RAD * (this.tilt + this.lean) + angle * .7 * tremor(t, 9.2));
    camera.translateY(.05 * shake * tremor(t, 3.1));
    this.knock(camera, sense.limiter, f.revShake, f.revRate, dt);

    const fov = base + this.widen;
    if (Math.abs(fov - camera.fov) > .01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }

  /** The same forces on a head strapped into a seat: it moves little and turns a lot. Runs after the camera took its calm place. */
  sway(camera: PerspectiveCamera, inside: boolean, sense: SpeedSense, rattle: number, dt: number): void {
    if (!sense.driving) return this.settle();
    const f = feel(), { ahead, aside, nitro, pace, course } = sense, quiet = lessMotion.matches ? 0 : 1;
    this.clock += dt;
    const push = clamp(ahead / FULL.launch, 0, 1.3), stop = clamp(-ahead / FULL.brake, 0, 1.3);
    this.back = damp(this.back, BOW.launch * push - BOW.brake * stop, 6, dt);
    this.lean = damp(this.lean, BOW.bend * clamp(aside / FULL.bend, -1, 1), 4, dt);
    this.throwHead(sense, f.seatHit, dt);

    const sin = Math.sin(course), cos = Math.cos(course), move = inside ? SEAT_MOVE.inside : SEAT_MOVE.hood;
    const forward = this.thrown.x * sin + this.thrown.z * cos, across = this.thrown.x * cos - this.thrown.z * sin;
    const slide = -SLIDE * f.seatForce * this.back * quiet;
    camera.position.x += move * this.thrown.x + slide * sin;
    camera.position.y += move * this.thrown.y;
    camera.position.z += move * this.thrown.z + slide * cos;

    this.gear = sense.shift || this.gear * Math.exp(-SHIFT_FADE * dt);
    this.hit = Math.max(this.hit * Math.exp(-5 * dt), Math.min(1.4, rattle));
    const shake = quiet * f.seatShake * (.8 * TREMOR.speed * pace * pace + .7 * TREMOR.launch * Math.min(1, push * push + .55 * nitro)
      + .8 * TREMOR.brake * stop * stop + .7 * TREMOR.gear * Math.abs(this.gear) + TREMOR.hit * this.hit);
    const t = this.clock, angle = MathUtils.DEG2RAD * shake, bow = quiet * f.seatForce;
    camera.rotateX(MathUtils.DEG2RAD * (bow * (this.back - NOD * 1.6 * this.gear) - SEAT_NOD * forward) + angle * tremor(t, 1.3));
    camera.rotateY(MathUtils.DEG2RAD * SEAT_TURN * across + angle * .8 * tremor(t, 5.7));
    camera.rotateZ(MathUtils.DEG2RAD * (SEAT_TILT * this.tilt + bow * this.lean) + angle * .7 * tremor(t, 9.2));
    this.knock(camera, sense.limiter, f.revSeat, f.revRate, dt);
  }

  /** An engine knocking on its limiter: one short kick for each cut, every time another way. */
  private knock(camera: PerspectiveCamera, limiter: number, force: number, rate: number, dt: number): void {
    this.revs = damp(this.revs, limiter, 12, dt);
    this.knocks += rate * dt;
    if (lessMotion.matches || this.revs * force < .01) return;
    const n = Math.floor(this.knocks), kick = MathUtils.DEG2RAD * KNOCK * force * this.revs * Math.exp(-KNOCK_FADE * (this.knocks - n));
    camera.rotateX(kick * Math.cos(GOLDEN * n));
    camera.rotateY(kick * Math.sin(GOLDEN * n));
    camera.rotateZ(kick * .8 * Math.cos(1.7 * GOLDEN * n));
  }

  /** Puts the lens back for a camera that no longer follows a driven car. */
  release(camera: PerspectiveCamera): void {
    if (this.base === undefined || camera.fov === this.base) return;
    this.settle();
    camera.fov = this.base;
    camera.updateProjectionMatrix();
  }

  /** The car stops at the wall and the head goes on, then swings back. */
  private throwHead(sense: SpeedSense, jolt: number, dt: number): void {
    if (sense.blow && jolt && !lessMotion.matches) {
      const k = -THROW * jolt * Math.sqrt(STIFF);
      this.fling.x += sense.blowX * k;
      this.fling.z += sense.blowZ * k;
      const cos = Math.cos(sense.course), sin = Math.sin(sense.course);
      const across = sense.blowX * cos - sense.blowZ * sin;
      const spin = Math.sign(across || 1) * Math.min(12, .6 * Math.abs(across) + .4 * sense.blow);
      this.tiltRate += ROLL * jolt * spin * Math.sqrt(STIFF);
    }
    if (sense.drop && jolt && !lessMotion.matches) this.fling.y -= Math.min(6, sense.drop) * .28 * jolt * Math.sqrt(STIFF);
    this.fling.clampLength(0, 1.7 * REACH * Math.max(1, jolt) * Math.sqrt(STIFF));
    // Small steps keep the spring stable through a slow frame.
    for (let left = Math.min(dt, .1); left > 1e-6; left -= 1 / 120) {
      const step = Math.min(left, 1 / 120), fade = Math.exp(-DAMP * step);
      this.fling.addScaledVector(this.thrown, -STIFF * step).multiplyScalar(fade);
      this.thrown.addScaledVector(this.fling, step);
      this.tiltRate = (this.tiltRate - STIFF * this.tilt * step) * fade;
      this.tilt += this.tiltRate * step;
    }
    this.thrown.clampLength(0, REACH * Math.max(1, jolt));
    this.thrown.y = clamp(this.thrown.y, -.6, .6);
    const most = ROLL_MAX * Math.max(1, jolt);
    this.tilt = clamp(this.tilt, -most, most);
  }
}
