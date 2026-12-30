import { MathUtils } from 'three';
import { popsExhaust } from '../../../../public/pvae/vehicle-audio.js';
import { clamp } from '../../models/utils';
import { afterfire } from '../graphics/afterfire';
import { EngineScream, abuse, type ScreamLevels } from './engine-scream';
import { GearShift, type ShiftLevels } from './gear-shift';
import type { ProceduralEngineTelemetry } from './procedural-engine';

/** Most each slider adds at 100% in a full slide. */
const LOUDER_DB = 5, BASS_DB = 6, GRIT = .3, REVS = .09, FORCE = .8;
/** The kick when the car breaks loose, in dB and seconds. */
const SURGE_DB = 3, SURGE_TIME = .55;
/** Slide angle where the engine starts to strain, rad, and speed, km/h. */
const FROM_ANGLE = .12, FROM_SPEED = 14;
const POPS_PER_SECOND = 3.2;

/** How far the revs sink each time the limiter lets go. */
const SAG = .08;

export interface DriftLevels { scream: ScreamLevels; gear: ShiftLevels; volume: number; force: number; revs: number; grit: number; bass: number; pops: number; angle: number; speed: number }

/** 0 with grip and 1 in a full slide. Angle and speed both have to be there; reversing is not a slide. */
export function slideStrain(slide: number, kmh: number, fullAngle: number, fullSpeed: number): number {
  const angle = Math.abs(slide);
  if (angle > 1.9) return 0;
  return MathUtils.smoothstep(angle, FROM_ANGLE, Math.max(FROM_ANGLE + .05, fullAngle * MathUtils.DEG2RAD))
    * clamp((kmh - FROM_SPEED) / Math.max(10, fullSpeed - FROM_SPEED), 0, 1) ** .7;
}

/** Makes the engine strain while the car slides: more load, more revs, louder, rougher and with bangs from the exhaust. Sound only. */
export class DriftEngine {
  strain = 0;
  private surge = 0;
  private clock = 0;
  private armed = true;
  private bangs = 0;
  private readonly shelf: BiquadFilterNode;
  private readonly level: GainNode;
  private readonly grit: GainNode;
  private readonly scream: EngineScream;
  private readonly gears: GearShift;
  private readonly sample = {} as ProceduralEngineTelemetry;

  /** `engine` carries the engine alone and is already connected to `out`. */
  constructor(private readonly ctx: BaseAudioContext, engine: AudioNode, out: AudioNode, private readonly noise: AudioBuffer) {
    this.shelf = ctx.createBiquadFilter();
    this.shelf.type = 'lowshelf';
    this.shelf.frequency.value = 170;
    this.level = ctx.createGain();
    this.grit = ctx.createGain();
    this.grit.gain.value = 0;
    const tear = ctx.createWaveShaper(), band = ctx.createBiquadFilter();
    // Uneven clipping adds the rasp of a pipe near its limit; a symmetric one only sounds like a fuzz pedal.
    tear.curve = Float32Array.from({ length: 1025 }, (_, i) => {
      const x = (i - 512) / 512;
      return Math.tanh(x > 0 ? 7 * x : 3.4 * x);
    });
    tear.oversample = '2x';
    band.type = 'bandpass';
    band.frequency.value = 850;
    band.Q.value = .5;
    engine.disconnect(out);
    this.scream = new EngineScream(ctx, out);
    const { input, output } = this.scream;
    this.gears = new GearShift(ctx, input.gain, output, noise);
    engine.connect(input);
    input.connect(this.shelf).connect(this.level).connect(output);
    input.connect(tear).connect(band).connect(this.grit).connect(output);
  }

  get limiter(): number { return this.scream.limiter; }

  /** Returns what the engine voice should play now. The car itself keeps its own revs. */
  update(dt: number, engine: ProceduralEngineTelemetry | undefined, slide: number, kmh: number, redline: number, set: DriftLevels): ProceduralEngineTelemetry | undefined {
    const now = this.ctx.currentTime, target = engine ? slideStrain(slide, kmh, set.angle, set.speed) : 0;
    // Lets go slowly, or every change of side would cut the roar in half.
    this.strain += (target - this.strain) * (1 - Math.exp(-(target > this.strain ? 11 : 2.6) * dt));
    this.clock += dt;
    this.surge = Math.max(0, this.surge - dt / SURGE_TIME);
    if (this.armed && this.strain > .3) {
      this.armed = false;
      this.surge = 1;
      this.bangs = 4;
    } else if (this.strain < .1) this.armed = true;
    const { strain, surge } = this;
    this.level.gain.setTargetAtTime(10 ** (set.volume * (LOUDER_DB * strain + SURGE_DB * surge * strain) / 20), now, .04);
    this.shelf.gain.setTargetAtTime(Math.min(14, set.bass * BASS_DB * strain), now, .06);
    this.grit.gain.setTargetAtTime(GRIT * set.grit * strain * (1 + .5 * surge), now, .05);
    const hurt = engine ? abuse(strain, engine.load, engine.rpm / Math.max(1, redline), set.scream.grip) : 0;
    this.scream.update(dt, hurt, engine ? Math.max(engine.rpm, this.sample.rpm || 0) : 0, redline, set.scream);
    this.gears.update(kmh > 6 ? engine?.gear : undefined, Math.max(strain, engine?.load ?? 0), set.gear);
    if (!engine) return undefined;
    this.pop(dt, set.pops);
    // The wheels grab and let go, so the note trembles instead of holding still.
    const tremble = .5 * Math.sin(this.clock * 43) + .3 * Math.sin(this.clock * 71 + 1.7) + .2 * Math.sin(this.clock * 19);
    const revs = set.revs * strain * (REVS * (1 + .5 * surge) + .013 * tremble);
    const { sample } = this;
    Object.assign(sample, engine);
    sample.rpm = Math.max(engine.rpm, Math.min(engine.rpm * (1 + revs), redline * (.985 + .015 * tremble))) * (1 - SAG * this.scream.sag * hurt);
    sample.load = clamp(engine.load + (1 - engine.load) * Math.min(1, FORCE * set.force * strain), 0, 1);
    return sample;
  }

  hush(): void {
    this.strain = this.surge = this.bangs = 0;
    const now = this.ctx.currentTime;
    this.level.gain.setTargetAtTime(1, now, .03);
    this.shelf.gain.setTargetAtTime(0, now, .03);
    this.grit.gain.setTargetAtTime(0, now, .03);
    this.scream.hush();
    this.gears.forget();
  }

  private pop(dt: number, amount: number): void {
    if (!amount || this.strain < .18) return;
    const first = this.bangs > 0;
    if (Math.random() > dt * (first ? 11 : POPS_PER_SECOND * this.strain) * Math.min(2, .4 + .6 * amount)) return;
    if (first) this.bangs--;
    this.bang(amount * this.strain * (.35 + .65 * Math.random()) * (first ? 1.25 : 1));
  }

  /** Unburnt fuel that goes off in the pipe: a crack with a short body under it. */
  private bang(power: number): void {
    if (popsExhaust(this.sample.vehicle)) afterfire.pop(power);
    const { ctx, noise, scream: { output: out } } = this, now = ctx.currentTime, pan = ctx.createStereoPanner();
    const crack = ctx.createBufferSource(), tone = ctx.createBiquadFilter(), snap = ctx.createGain(), body = ctx.createOscillator(), thump = ctx.createGain();
    crack.buffer = noise;
    tone.type = 'lowpass';
    tone.frequency.setValueAtTime(2600 + 1800 * Math.random(), now);
    tone.frequency.exponentialRampToValueAtTime(320, now + .07);
    snap.gain.setValueAtTime(.95 * power, now);
    snap.gain.exponentialRampToValueAtTime(.001, now + .05 + .05 * Math.random());
    body.frequency.setValueAtTime(150 + 50 * Math.random(), now);
    body.frequency.exponentialRampToValueAtTime(58, now + .09);
    thump.gain.setValueAtTime(.7 * power, now);
    thump.gain.exponentialRampToValueAtTime(.001, now + .12);
    pan.pan.value = .5 * (Math.random() - .5);
    crack.connect(tone).connect(snap).connect(pan);
    body.connect(thump).connect(pan);
    pan.connect(out);
    crack.start(now, Math.random() * 1.7, .14);
    body.start(now);
    body.stop(now + .14);
    body.onended = () => pan.disconnect();
  }
}
