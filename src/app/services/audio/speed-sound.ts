import { clamp } from '../../models/utils';
import { downpour, feel } from '../game/speed-feel';
import { speedSense } from '../graphics/speed-sense';
import { DriftEngine } from './drift-engine';
import { PassingSounds, type Solid } from './passing';
import type { ProceduralEngineTelemetry } from './procedural-engine';
import { RainSound } from './rain-sound';
import { loopedNoise } from './sfx';
import { ThunderSound } from './thunder';
import { WindSound } from './wind';

const CLEAR_HZ = 19000;
/** Two close tones beat against each other like ears after a bang. */
const RING_HZ = [3140, 3163] as const;

type Loop = ReturnType<typeof loopedNoise>;

/** Every sound that comes from the speed. */
export class SpeedSound {
  private readonly wind: WindSound;
  private readonly passing: PassingSounds;
  private readonly slide: DriftEngine;
  private readonly roll: Loop;
  private readonly tread: Loop;
  private readonly thunder: ThunderSound;
  private rain?: RainSound;
  private muffle?: { filter: BiquadFilterNode; ring: GainNode };
  private silent = true;

  constructor(private readonly ctx: AudioContext, private readonly world: GainNode, private readonly master: AudioNode, private readonly noise: AudioBuffer,
    engine: AudioNode) {
    this.slide = new DriftEngine(ctx, engine, world, noise);
    this.thunder = new ThunderSound(ctx, world);
    this.wind = new WindSound(ctx, world);
    this.passing = new PassingSounds(ctx, world, noise);
    this.roll = loopedNoise(ctx, noise, 'lowpass', 260, world, .5);
    this.tread = loopedNoise(ctx, noise, 'bandpass', 700, world, 1.1);
  }

  /** The engine as it should sound now: strained while the car slides. */
  engine(dt: number, sample: ProceduralEngineTelemetry | undefined, redline: number): ProceduralEngineTelemetry | undefined {
    const f = feel(), s = speedSense;
    const voice = this.slide.update(dt, sample, s.driving ? s.slide : 0, s.speed * 3.6, redline, {
      volume: f.slideVolume, force: f.slideForce, revs: f.slideRevs, grit: f.slideGrit, bass: f.slideBass, pops: f.slidePops, angle: f.slideAngle, speed: f.slideSpeed,
      scream: { level: f.scream, rough: f.screamRough, cut: f.screamCut, grip: Math.min(1, .7 * f.screamGrip), from: f.revFrom / 100 },
      gear: { bang: f.gearBang, clunk: f.gearClunk, cut: f.gearCut },
    });
    s.limiter = s.driving ? this.slide.limiter : 0;
    return voice;
  }

  update(dt: number, tunnel: boolean, solid?: Solid): void {
    const f = feel(), s = speedSense, now = this.ctx.currentTime;
    this.silent = false;
    s.tunnel = tunnel;
    this.wind.update({ kmh: s.speed * 3.6, slide: s.slide, nitro: s.nitro, tunnel }, {
      volume: f.wind, from: f.windFrom, low: f.windLow, high: f.windHigh, whistle: f.windWhistle, gust: f.windGust, side: f.windSide,
    });
    if (s.driving) {
      const { place, travel } = s;
      this.passing.cars({ pos: place, vel: travel }, s.cars, f.whooshCar);
      this.passing.edges(dt, place.x, place.y, s.course, s.speed, solid, tunnel, f.whooshSide);
    } else this.passing.hush();
    const turn = clamp(s.speed / 38, 0, 1.3), rate = .55 + .75 * turn;
    this.roll.gain.gain.setTargetAtTime(f.roll * 1.15 * turn ** 1.1, now, .1);
    this.roll.src.playbackRate.setTargetAtTime(rate, now, .1);
    this.tread.gain.gain.setTargetAtTime(f.roll * .17 * turn ** 1.3, now, .1);
    this.tread.filter.frequency.setTargetAtTime(420 + 620 * turn, now, .1);
    if (f.rainSound) this.rain ??= new RainSound(this.ctx, this.world);
    this.rain?.update(f.rainSound * (tunnel ? 0 : 1), turn, Number(downpour()));
    this.thunder.update(f.thunder);
    this.dull(f.dazeSound * s.daze, now);
  }

  /** Closes the world behind a filter while the driver is dazed, and opens it again as the head clears. */
  private dull(daze: number, now: number): void {
    if (daze < .02) {
      if (!this.muffle) return;
      this.muffle.ring.gain.setTargetAtTime(0, now, .1);
      this.muffle.filter.frequency.setTargetAtTime(CLEAR_HZ, now, .12);
      return;
    }
    const { filter, ring } = this.muffle ??= this.shut();
    const deep = Math.min(1, daze);
    filter.frequency.setTargetAtTime(CLEAR_HZ * (420 / CLEAR_HZ) ** Math.min(1, deep * 1.25), now, .03);
    ring.gain.setTargetAtTime(.055 * Math.min(1.6, daze) ** 1.3, now, .06);
  }

  private shut(): { filter: BiquadFilterNode; ring: GainNode } {
    const { ctx, world, master } = this, filter = ctx.createBiquadFilter(), ring = ctx.createGain();
    filter.type = 'lowpass';
    filter.frequency.value = CLEAR_HZ;
    ring.gain.value = 0;
    world.disconnect(master);
    world.connect(filter).connect(master);
    ring.connect(master);
    for (const hz of RING_HZ) {
      const tone = ctx.createOscillator();
      tone.frequency.value = hz;
      tone.connect(ring);
      tone.start();
    }
    return { filter, ring };
  }

  hush(): void {
    if (this.silent) return;
    this.silent = true;
    const now = this.ctx.currentTime;
    this.wind.hush();
    this.thunder.hush();
    this.passing.hush();
    this.slide.hush();
    speedSense.limiter = 0;
    this.rain?.hush();
    for (const loop of [this.roll, this.tread]) loop.gain.gain.setTargetAtTime(0, now, .03);
    this.dull(0, now);
  }
}
