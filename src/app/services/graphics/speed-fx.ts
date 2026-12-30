import { Color, Vector3, type DirectionalLight, type OrthographicCamera, type PerspectiveCamera, type Scene } from 'three';
import { CONFIG } from '../../models/constants';
import { clamp } from '../../models/utils';
import type { Vehicle } from '../../models/vehicle';
import type { PostProcessingService } from '../post-processing.service';
import { wheelShow } from '../../models/wheel-turn';
import { downpour, feel, feelOn, speedFeel } from '../game/speed-feel';
import { playerBrake } from '../../models/player-brake';
import { afterfire } from './afterfire';
import { leavesHere } from '../places/real-road/leaf-spots';
import { AirField } from './air-field';
import { rainMark } from './anime-output';
import { renderOrigin } from './render-origin';
import type { CockpitCamera } from './cockpit-camera';
import { hotSparks } from './hot-sparks';
import { RainSpray } from './rain-spray';
import { SpeedCamera } from './speed-camera';
import { blowGrass } from '../places/real-road/grass-wind';
import { speedSense } from './speed-sense';
import { storm } from './storm';
import type { ThirdPersonCamera } from './third-person-camera';
import { WheelBlur } from './wheel-blur';

const BLUR_FROM = 70 / CONFIG.MS_TO_KMH;
const BLUR_RANGE = 90 / CONFIG.MS_TO_KMH;

export const RAIN = { name: 'Chuva', most: 9000, box: [30, 15, 30], drift: [1.6, -15, .9], size: [.009, .03], hold: 1 / 34, near: [1.1, 3.2] } as const;
/** More drops, bigger, faster and driven by the wind. */
export const POUR = { name: 'Chuva torrencial', most: 18000, box: [27, 14, 27], drift: [5.5, -23, 2.6], size: [.0125, .05], hold: 1 / 30, near: [.9, 2.6] } as const;
/** The same rain for the two cameras high above the car: it falls around the car, with streaks long and wide enough to see from there. */
export const RAIN_HIGH = { name: 'Chuva vista de cima', most: 14000, box: [170, 24, 170], drift: [1.6, -15, .9], size: [.02, .06], hold: 1 / 11, near: [4, 11], least: .75, faint: .8, slant: .3 } as const;
export const POUR_HIGH = { ...RAIN_HIGH, name: 'Chuva torrencial vista de cima', most: 22000, drift: [5.5, -23, 2.6], size: [.025, .08], hold: 1 / 13, least: .9 } as const;
export const DUST = { name: 'Poeira no ar', most: 900, box: [34, 9, 34], drift: [.5, -.12, .3], size: [.011, .011], hold: 1 / 60, near: [.7, 2.2], round: true } as const;
const LEAVES = { name: 'Folhas no ar', most: 150, box: [40, 9, 40], drift: [1.1, -.7, .7], size: [.045, .1], hold: 1 / 160, near: [1.2, 3.4], leaf: true } as const;

const day = { rain: new Color(.74, .82, .92), rain2: new Color(.9, .95, 1), dust: new Color(1, .93, .76), dust2: new Color(.84, .8, .7), leaf: new Color(.62, .33, .07), leaf2: new Color(.3, .42, .09), spray: new Color(.74, .79, .85) };
const NIGHT = new Color(.16, .2, .32);
const tone = new Color(), tone2 = new Color(), body = new Vector3();

type Post = Pick<PostProcessingService, 'speedScreen' | 'rainPass' | 'lowTier' | 'aspect' | 'visualStyle'>;

/** Everything the speed does to the picture: reads the car, moves the chase camera and feeds the screen, the air and the rain. */
export class SpeedFx {
  private readonly chase = new SpeedCamera();
  private readonly head = new SpeedCamera();
  private readonly rain = new AirField(RAIN);
  private readonly pour = new AirField(POUR);
  private readonly rainHigh = new AirField(RAIN_HIGH);
  private readonly pourHigh = new AirField(POUR_HIGH);
  private readonly dust = new AirField(DUST);
  private readonly leaves = new AirField(LEAVES);
  private readonly spray = new RainSpray();
  private readonly wheels = new WheelBlur();
  private blurs = true;
  private falling = 0;
  /** 0 in plain rain, 1 in a downpour. */
  private heavy = 0;
  private clock = 0;
  private covered = false;
  private menu = false;
  private readonly over = new Vector3();

  /** Call before the camera moves. `driven` is false in menus, on foot and while the car falls off the mountain. */
  sense(dt: number, x: number, y: number, z: number, vx: number, vz: number, angle: number, nitro: boolean, driven: boolean, menu = false): void {
    this.menu = menu;
    if (driven && feelOn()) speedSense.update(dt, x, y, z, vx, vz, angle, nitro);
    else if (speedSense.driving) speedSense.rest();
  }

  /** Call once the chase camera has taken its place. */
  move(camera: ThirdPersonCamera, shaking: number, dt: number): void {
    if (speedSense.driving) this.chase.move(camera, camera.aim, speedSense, shaking, dt);
    else this.chase.release(camera);
  }

  /** Lets the forces of the car move the head in the hood and driver views. */
  seat(camera: CockpitCamera, shaking: number): void {
    camera.sway = feelOn() ? (inside, dt) => this.head.sway(camera, inside, speedSense, shaking, dt) : undefined;
  }

  /** Blur of the lens view around `at`. In the chase and seat views the speed screen draws its own, except in the pixel style. */
  blur(post: PostProcessingService, chase: boolean, wanted: boolean, at: Vector3, speed: number, nitro: boolean, dt: number): void {
    this.blurs = wanted;
    const own = feelOn() && chase && !post.pixelArt();
    const target = wanted && !own ? clamp((speed - BLUR_FROM) / BLUR_RANGE, 0, 1) * (nitro ? 1 : 0.75) : 0;
    post.setSpeedBlur(target, dt, at.x * 0.5 + 0.5, at.y * 0.5 + 0.5);
  }

  /** Softens the sun under rain clouds. The caller sets the light again on the next frame. */
  overcast(sun: DirectionalLight): void {
    const cover = Math.min(1, this.falling * feel().rainSky);
    if (!cover && !this.covered) return;
    this.covered = cover > 0;
    sun.shadow.intensity = 1 - .8 * cover;
    sun.intensity *= 1 - (.62 + .16 * this.heavy) * cover;
  }

  /** @param high what the two cameras above the car look at, or null for the lens behind or inside the car. From above only the rain shows. */
  frame(scene: Scene, camera: PerspectiveCamera | OrthographicCamera, high: Vector3 | null, seat: { inside: boolean } | undefined, post: Post, night: number, dt: number,
    player: Vehicle | null, traffic?: readonly Vehicle[], police?: readonly Vehicle[]): void {
    const { speedScreen, rainPass } = post;
    speedSense.cars = [traffic, police];
    blowGrass(player, traffic, police);
    const { wheelSpin, wheelBlur, sparks, sparksGlow, sparksReach, footBrake, flame, flameTime, flameSparks, flameFlash } = feel(), { groups } = speedFeel();
    playerBrake.share = feelOn() && groups.brake ? Math.max(.2, footBrake / 100) : 1;
    Object.assign(afterfire, { level: flame, time: flameTime, sparks: flameSparks, flash: flameFlash });
    afterfire.update(player, dt, post.lowTier ? .5 : 1);
    // The soot of a backfire shares these streaks and still glows with the group of the sparks off.
    Object.assign(hotSparks, { level: sparks, glow: feelOn() && groups.sparks ? sparksGlow : 1, reach: sparksReach });
    hotSparks.update(scene, dt);
    Object.assign(wheelShow, { on: feelOn() && groups.wheels, spin: wheelSpin, blur: wheelBlur });
    this.wheels.update(scene, seat ? null : player);
    if (!feelOn() || high && this.menu) {
      this.falling = 0;
      for (const field of [this.rain, this.pour, this.rainHigh, this.pourHigh, this.dust, this.leaves]) field.hide();
      storm.rest();
      this.spray.hide();
      rainPass.enabled = false;
      rainMark.value = 0;
      speedScreen.rest();
      return;
    }
    const f = feel(), raining = Number(speedFeel().groups.rain && !speedSense.tunnel);
    this.clock += dt;
    this.falling += (raining - this.falling) * (1 - Math.exp(-(speedSense.tunnel ? 7 : 2.5) * dt));
    if (this.falling < .004) this.falling = 0;
    this.heavy += (Number(downpour()) - this.heavy) * (this.falling ? 1 - Math.exp(-1.6 * dt) : 1);
    const { falling, heavy } = this;
    if (!raining && !speedSense.tunnel) storm.rest();
    camera.getWorldDirection(body);
    storm.update(dt, falling, downpour(), speedFeel().groups.storm ? downpour() ? f.pourRate : f.thunderRate : 0, Math.atan2(body.x, body.z));
    const paint = (a: Color, b: Color, dim = 1) => {
      tone.copy(a).lerp(NIGHT, .82 * night * dim);
      tone2.copy(b).lerp(NIGHT, .82 * night * dim);
    };
    paint(day.rain, day.rain2);
    const center = high ? this.over.set(high.x - renderOrigin.x, high.y + 8, high.z - renderOrigin.z) : camera.position;
    for (const [field, above, share, alpha] of [[this.rain, false, 1 - heavy, .7], [this.pour, false, heavy, .62], [this.rainHigh, true, 1 - heavy, .34], [this.pourHigh, true, heavy, .38]] as const) {
      field.update(scene, camera, dt, above === !!high ? f.rain * falling * share : 0, Math.min(1, alpha * f.rainAlpha), 1, tone, tone2, center);
    }
    paint(day.dust, day.dust2);
    const rush = speedSense.driving ? .18 + .82 * Math.min(1, speedSense.pace * 1.2) : .18, dry = 1 - this.falling;
    this.dust.update(scene, camera, dt, high ? 0 : f.dust * dry, Math.min(1, .62 * f.airAlpha * rush), f.airSize, tone, tone2);
    paint(day.leaf, day.leaf2);
    this.leaves.update(scene, camera, dt, high || speedSense.tunnel ? 0 : f.leaves * leavesHere.value, Math.min(1, .95 * f.airAlpha), f.airSize, tone, tone2);
    paint(day.spray, day.spray, .8);
    this.spray.update(scene, center, dt, f.rainSpray * falling * (1 + .8 * heavy), tone, player, [traffic, police]);
    rainPass.prepare(camera, falling, night, this.clock, heavy, high ? .85 * camera.position.distanceTo(center) : 0);
    rainMark.value = Math.min(1, falling * f.rainSky);
    if (high) return speedScreen.rest();
    speedScreen.blurs = this.blurs;
    const car = player?.mesh && !seat ? player.mesh.getWorldPosition(body) : null;
    if (car) car.y += .55;
    speedScreen.prepare(camera, car, !!seat?.inside, post.visualStyle() === 'anime', speedSense, falling * (1 + .15 * heavy), post.aspect, dt, post.lowTier);
  }
}
