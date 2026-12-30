import { MathUtils } from 'three';
import { clamp, mulberry32 } from '../../models/utils';

/** Level the scream reaches at 100%, and the loudness every engine is brought to before it is torn, so a small one screams as loud. */
const SCREAM = .3, DRIVEN_TO = 1.5, MOST_DRIVE = 60;
/** Share of the revs where a hard pull starts to hurt the engine, and where it hurts the most. */
const HURT = [.72, .97] as const;
/** Seconds the limiter holds, and seconds it lets go. */
const HOLD = [.45, 1.1] as const, FREE = [.35, .9] as const;
/** Seconds near the redline before the limiter steps in. */
const WAIT = .25;
/** How often the limiter cuts the fuel, per second. */
const CUTS = 15;

/** `from` is the share of the redline where the limiter steps in. */
export interface ScreamLevels { level: number; rough: number; cut: number; grip: number; from: number }

/** 0 for an engine at ease and 1 for one about to break. A slide counts in full, a hard pull on the straight as much as `grip`. */
export function abuse(strain: number, load: number, revs: number, grip: number): number {
  return clamp(Math.max(strain, grip * clamp(load, 0, 1) ** 2 * MathUtils.smoothstep(revs, ...HURT)), 0, 1);
}

/** Two seconds of a limiter: channel 0 is how much sound each cut removes, channel 1 the bang when the fuel comes back. */
function limiterLoop(ctx: BaseAudioContext): AudioBuffer {
  const { sampleRate } = ctx, seconds = 2, buffer = ctx.createBuffer(2, seconds * sampleRate, sampleRate), random = mulberry32(41);
  const cut = buffer.getChannelData(0), bang = buffer.getChannelData(1), total = seconds * CUTS;
  for (let n = 0; n < total; n++) {
    const from = Math.round((n + .12 * random()) / CUTS * sampleRate), length = Math.round((.024 + .008 * random()) * sampleRate), power = .55 + .45 * random();
    for (let i = 0; i < length && from + i < cut.length; i++) cut[from + i] = Math.min(1, i / 60, (length - i) / 60);
    let low = 0;
    for (let i = 0; i < .03 * sampleRate; i++) {
      const at = (from + length + i) % bang.length, t = i / sampleRate;
      low += ((random() * 2 - 1) - low) * (.12 + .5 * Math.exp(-t * 220));
      bang[at] += power * Math.exp(-t * 130) * (1.6 * low + .5 * Math.sin(2 * Math.PI * (210 - 2300 * t) * t));
    }
  }
  return buffer;
}

/** Straight for normal levels and rounded near the top, so a screaming engine never crackles. */
function ceiling(ctx: BaseAudioContext): WaveShaperNode {
  const shaper = ctx.createWaveShaper(), from = .55, room = .4;
  shaper.curve = Float32Array.from({ length: 4097 }, (_, i) => {
    const x = (i - 2048) / 2048 * 3, size = Math.abs(x);
    return Math.sign(x) * (size < from ? size : from + room * Math.tanh((size - from) / room));
  });
  return shaper;
}

/** An engine asked for more than it can give, whatever its power: torn, rough and hitting its limiter. Sound only. */
export class EngineScream {
  /** Everything the engine plays goes in here, and out through the ceiling. */
  readonly input: GainNode;
  readonly output: GainNode;
  private readonly meter: AnalyserNode;
  private readonly wave = new Float32Array(1024);
  private readonly drive: GainNode;
  private readonly voice: GainNode;
  private readonly throat: BiquadFilterNode;
  private readonly shake: OscillatorNode;
  private readonly depth: GainNode;
  private readonly cuts: GainNode;
  private readonly bangs: GainNode;
  private loud = .1;
  private hitting = 0;
  private wait = 0;
  private pause = 1;
  private held = 0;
  private heard = false;

  constructor(private readonly ctx: BaseAudioContext, out: AudioNode) {
    const filter = (type: BiquadFilterType, hz: number, q: number, db = 0) => {
      const node = ctx.createBiquadFilter();
      node.type = type;
      node.frequency.value = hz;
      node.Q.value = q;
      node.gain.value = db;
      return node;
    };
    const gain = (value: number) => {
      const node = ctx.createGain();
      node.gain.value = value;
      return node;
    };
    const top = ceiling(ctx);
    // The curve covers three times full scale.
    this.input = gain(1);
    this.output = gain(1);
    this.output.connect(gain(1 / 3)).connect(top);
    top.connect(out);

    this.meter = ctx.createAnalyser();
    this.meter.fftSize = 1024;
    this.input.connect(this.meter);

    const tear = ctx.createWaveShaper();
    tear.curve = Float32Array.from({ length: 2049 }, (_, i) => {
      const x = (i - 1024) / 1024 * 4;
      return .9 * Math.tanh(1.5 * x + .35) - .9 * Math.tanh(.35) + .16 * Math.sin(5 * x);
    });
    tear.oversample = '2x';
    this.drive = gain(1);
    this.voice = gain(0);
    this.throat = filter('peaking', 1900, 1.1, 9);
    const rasp = gain(1);
    this.input.connect(filter('highpass', 130, .7)).connect(this.drive).connect(tear).connect(filter('highpass', 260, .7))
      // Leaves room for the tyres, which sing near 1000 Hz.
      .connect(filter('peaking', 1000, 1.4, -7)).connect(this.throat).connect(filter('lowpass', 4800, .6)).connect(rasp).connect(this.voice).connect(this.output);

    // A level that shakes 40 to 70 times a second is what makes a scream, human or engine, impossible to ignore.
    this.shake = ctx.createOscillator();
    this.shake.type = 'sawtooth';
    this.shake.frequency.value = 50;
    this.depth = gain(0);
    this.shake.connect(this.depth).connect(rasp.gain);
    this.shake.start();

    const loop = ctx.createBufferSource(), split = ctx.createChannelSplitter(2);
    loop.buffer = limiterLoop(ctx);
    loop.loop = true;
    loop.connect(split);
    this.cuts = gain(0);
    this.bangs = gain(0);
    split.connect(this.cuts, 0).connect(this.input.gain);
    split.connect(this.bangs, 1).connect(this.output);
    loop.start();
  }

  /** 1 just after the limiter let go and 0 once the revs are back up. */
  get sag(): number { return this.hitting || !this.heard ? 0 : clamp(this.wait / this.pause, 0, 1); }

  /** 1 while the limiter cuts, a little while it lets go for a moment, 0 for an engine below it. */
  get limiter(): number { return this.held < WAIT ? 0 : this.hitting ? 1 : .35; }

  update(dt: number, amount: number, rpm: number, redline: number, set: ScreamLevels): void {
    const now = this.ctx.currentTime, revs = clamp(rpm / Math.max(1, redline), 0, 1);
    this.meter.getFloatTimeDomainData(this.wave);
    let sum = 0;
    for (const v of this.wave) sum += v * v;
    // Slow, so it levels one car against another without flattening each burn.
    this.loud += (Math.max(.004, Math.sqrt(sum / this.wave.length)) - this.loud) * (1 - Math.exp(-3 * dt));
    this.drive.gain.setTargetAtTime(Math.min(MOST_DRIVE, DRIVEN_TO / this.loud) / 4, now, .08);
    this.voice.gain.setTargetAtTime(SCREAM * set.level * amount ** 1.2, now, .05);
    this.throat.frequency.setTargetAtTime(1150 + 850 * revs * revs, now, .06);
    this.shake.frequency.setTargetAtTime(clamp(rpm / 120, 25, 75), now, .05);
    this.depth.gain.setTargetAtTime(Math.min(.95, .5 * set.rough * amount), now, .06);

    this.wait = Math.max(0, this.wait - dt);
    // Waits a moment, or every gear change on the straight would stutter.
    this.held = amount >= .5 && revs >= set.from ? this.held + dt : 0;
    this.heard = set.cut > 0;
    if (this.held < WAIT) this.hitting = this.wait = 0;
    else if (this.wait <= 0) {
      this.hitting = this.hitting ? 0 : 1;
      const [least, most] = this.hitting ? HOLD : FREE;
      this.wait = this.pause = least + (most - least) * Math.random();
    }
    this.cuts.gain.setTargetAtTime(-Math.min(.92, .72 * set.cut) * this.hitting, now, .012);
    this.bangs.gain.setTargetAtTime(.34 * set.cut * this.hitting, now, .012);
  }

  hush(): void {
    const now = this.ctx.currentTime;
    this.hitting = this.wait = this.held = 0;
    for (const { gain } of [this.voice, this.cuts, this.bangs, this.depth]) gain.setTargetAtTime(0, now, .03);
  }
}
