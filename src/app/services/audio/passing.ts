import { clamp } from '../../models/utils';
import { RAIL_OFFSET } from '../places/real-road/real-road';

/** Another car, in plan. */
export interface Passer { pos: { x: number; y: number }; vel: { x: number; y: number }; alive?: boolean }
/** True where a wall, rail, post or trunk stands. */
export type Solid = (x: number, z: number) => boolean;

/** True beyond the rail of a mapped road. */
export const pastRail = (near?: { offset: number; radius: number }): boolean => !!near && near.offset > near.radius + RAIL_OFFSET;

/** Seconds before the closest point when the sound starts, so its peak lands on the car. */
const NOTICE = .24;
const NEAR_CAR = 9, SLOWEST = 7, AGAIN = 1.3;
/** Gaps looked at on each side of the car, metres from its centre. */
const REACH = [1.7, 2.7, 4, 5.8] as const;
const LOOK_EVERY = 1 / 40, POST = 4;

interface Whoosh { delay: number; side: number; power: number; speed: number; rise: number; fall: number }

function playPass(ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer, w: Whoosh): void {
  const now = ctx.currentTime, peak = now + Math.max(.02, w.delay), start = Math.max(now, peak - w.rise), end = peak + w.fall;
  const source = ctx.createBufferSource(), air = ctx.createBiquadFilter(), push = ctx.createBiquadFilter(), airGain = ctx.createGain(), pushGain = ctx.createGain(), pan = ctx.createStereoPanner();
  const pitch = 620 + 26 * w.speed;
  source.buffer = noise;
  source.loop = true;
  air.type = 'bandpass';
  air.Q.value = .8;
  // The pitch drops as it goes by.
  air.frequency.setValueAtTime(pitch * 1.45, start);
  air.frequency.setValueAtTime(pitch * 1.35, Math.max(start, peak - .03));
  air.frequency.exponentialRampToValueAtTime(pitch * .5, end);
  push.type = 'lowpass';
  push.frequency.value = 150;
  for (const [gain, level, length] of [[airGain, w.power, 1], [pushGain, w.power * 1.5, .7]] as const) {
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(.0002, level), peak);
    gain.gain.exponentialRampToValueAtTime(.0001, peak + w.fall * length);
  }
  pan.pan.setValueAtTime(.25 * w.side, start);
  pan.pan.linearRampToValueAtTime(.95 * w.side, peak + .4 * w.fall);
  source.connect(air).connect(airGain).connect(pan);
  source.connect(push).connect(pushGain).connect(pan);
  pan.connect(out);
  source.start(start, Math.random() * 1.5);
  source.stop(end + .02);
  source.onended = () => pan.disconnect();
}

class Side {
  private readonly filter: BiquadFilterNode;
  private readonly gain: GainNode;
  closeness = 0;
  since = 0;

  constructor(ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer, readonly sign: number) {
    const source = ctx.createBufferSource(), pan = ctx.createStereoPanner();
    source.buffer = noise;
    source.loop = true;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'bandpass';
    this.filter.Q.value = .7;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    pan.pan.value = .85 * sign;
    source.connect(this.filter).connect(this.gain).connect(pan).connect(out);
    source.start(0, sign > 0 ? .7 : 0);
  }

  wash(now: number, level: number, speed: number, tau = .05): void {
    this.gain.gain.setTargetAtTime(level, now, tau);
    this.filter.frequency.setTargetAtTime(500 + 32 * speed, now, .08);
  }
}

/** Air thrown back by what the car leaves behind: other cars, walls, rails, posts and tunnel mouths. */
export class PassingSounds {
  private readonly heard = new WeakMap<object, number>();
  private readonly sides: readonly Side[];
  private wait = 0;
  private inside = false;
  private road = 0;

  constructor(private readonly ctx: BaseAudioContext, private readonly out: AudioNode, private readonly noise: AudioBuffer) {
    this.sides = [1, -1].map(sign => new Side(ctx, out, noise, sign));
  }

  cars(me: Passer, lists: readonly (readonly Passer[] | undefined)[], volume: number): void {
    if (!volume) return;
    const now = this.ctx.currentTime, course = Math.atan2(me.vel.x, me.vel.y);
    for (const list of lists) {
      for (const car of list ?? []) {
        const x = car.pos.x - me.pos.x, z = car.pos.y - me.pos.y;
        if (Math.abs(x) > 45 || Math.abs(z) > 45 || car.pos === me.pos || car.alive === false) continue;
        const vx = car.vel.x - me.vel.x, vz = car.vel.y - me.vel.y, square = vx * vx + vz * vz;
        if (square < SLOWEST ** 2) continue;
        const wait = -(x * vx + z * vz) / square;
        if (wait < 0 || wait > NOTICE || now - (this.heard.get(car) ?? -9) < AGAIN) continue;
        const px = x + vx * wait, pz = z + vz * wait, miss = Math.hypot(px, pz);
        if (miss > NEAR_CAR) continue;
        this.heard.set(car, now);
        const speed = Math.sqrt(square), close = 1 - miss / NEAR_CAR;
        // Right of the car is -x when it looks towards +z.
        const side = clamp(-(px * Math.cos(course) - pz * Math.sin(course)) / 2, -1, 1);
        playPass(this.ctx, this.out, this.noise, {
          delay: wait, side, speed, power: volume * 1.4 * (.35 + .65 * close) * clamp(speed / 42, .15, 1.25), rise: clamp(5 / speed, .1, .24), fall: clamp(11 / speed, .2, .5),
        });
      }
    }
  }

  edges(dt: number, x: number, z: number, course: number, speed: number, solid: Solid | undefined, tunnel: boolean, volume: number): void {
    const now = this.ctx.currentTime, rush = clamp((speed - 9) / 30, 0, 1.2);
    if (tunnel !== this.inside) {
      this.inside = tunnel;
      if (rush && volume) for (const side of [-.8, .8]) playPass(this.ctx, this.out, this.noise, { delay: .1, side, speed: speed * .5, power: volume * .8 * rush, rise: .1, fall: .7 });
    }
    this.wait -= dt;
    this.road += speed * dt;
    if (this.wait > 0) return;
    this.wait = LOOK_EVERY;
    const post = this.road >= POST;
    if (post) this.road %= POST;
    for (const side of this.sides) {
      let closeness = 0;
      if (solid && rush && volume) {
        const rx = -Math.cos(course) * side.sign, rz = Math.sin(course) * side.sign;
        const at = REACH.findIndex(reach => solid(x + rx * reach, z + rz * reach));
        if (at >= 0) closeness = 1 - at * .24;
      }
      // Something that was not there a moment ago: a post, a corner of a wall, the start of a rail.
      if (closeness - side.closeness > .2 && now - side.since > .11) {
        side.since = now;
        playPass(this.ctx, this.out, this.noise, { delay: .03, side: side.sign, speed: speed * 1.3, power: volume * .8 * closeness * rush, rise: .03, fall: .16 });
      }
      side.closeness += (closeness - side.closeness) * (closeness > side.closeness ? 1 : .35);
      const level = volume * .7 * side.closeness ** 1.6 * rush;
      side.wash(now, level * (post ? 1.7 : .8), speed, post ? .012 : .05);
    }
  }

  hush(): void {
    for (const side of this.sides) side.wash(this.ctx.currentTime, 0, 0, .03);
  }
}
