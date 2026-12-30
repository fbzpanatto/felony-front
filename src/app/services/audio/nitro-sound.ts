import { loopedNoise } from './sfx';

type Loop = ReturnType<typeof loopedNoise>;

/** Seconds from the click of the valve to the blast of the gas. */
const VALVE = .06;

/**
 * Nitro as a recording of a real system measures: a click and a thump of the valve, a blast, then a hiss with two humps, one near 600 Hz and one near 3 kHz.
 * It has no steady note. When the valve shuts, the pipe empties with a dull whomp.
 */
export class NitroSound {
  private readonly body: Loop;
  private readonly throat: Loop;
  private readonly air: Loop;
  private readonly roar: Loop;
  private on = false;
  private flutter = 0;

  constructor(private readonly ctx: AudioContext, private readonly out: AudioNode, private readonly noise: AudioBuffer) {
    this.body = loopedNoise(ctx, noise, 'bandpass', 570, out, 1.5);
    this.throat = loopedNoise(ctx, noise, 'bandpass', 3200, out, 3);
    this.air = loopedNoise(ctx, noise, 'highpass', 6800, out, .5);
    this.roar = loopedNoise(ctx, noise, 'lowpass', 170, out, .7);
    // Each layer reads the noise at its own pace, or they would swell together.
    this.throat.src.playbackRate.value = 1.13;
    this.air.src.playbackRate.value = .91;
    this.roar.src.playbackRate.value = .57;
  }

  update(on: boolean): void {
    if (on !== this.on) {
      this.on = on;
      if (on) this.open();
      else this.shut();
    }
    const now = this.ctx.currentTime;
    if (!on || now < this.flutter) return;
    // The flow is never even: small gusts, stronger in the low part.
    this.flutter = now + .07;
    const gust = () => .82 + .36 * Math.random();
    this.body.gain.gain.setTargetAtTime(BODY * gust(), now, .05);
    this.roar.gain.gain.setTargetAtTime(ROAR * (.6 + .8 * Math.random()), now, .03);
    this.throat.gain.gain.setTargetAtTime(THROAT * gust(), now, .06);
  }

  private open(): void {
    const { ctx } = this, now = ctx.currentTime;
    this.flutter = now + VALVE + .75;
    this.knock(now, 145, 62, .2, .42);
    this.burst(now, 'bandpass', 2600, 1500, .022, .5);
    const blast = now + VALVE;
    this.knock(blast, 235, 90, .3, .5);
    this.burst(blast, 'lowpass', 5200, 700, .55, .42);
    for (const [loop, level, peak, tau] of [[this.body, BODY, 3.4, .2], [this.throat, THROAT, 3, .16], [this.air, AIR, 2.2, .24], [this.roar, ROAR, 3, .26]] as const) {
      const { gain } = loop.gain;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.setValueAtTime(gain.value, blast);
      gain.linearRampToValueAtTime(level * peak, blast + .025);
      gain.setTargetAtTime(level, blast + .1, tau);
    }
  }

  private shut(): void {
    const now = this.ctx.currentTime;
    this.knock(now, 290, 170, .3, .24);
    this.burst(now, 'lowpass', 900, 230, .42, .55);
    for (const [loop, tau] of [[this.throat, .05], [this.air, .035], [this.body, .13], [this.roar, .1]] as const) {
      const { gain } = loop.gain;
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(0, now, tau);
    }
  }

  /** A soft drum hit that falls in pitch. */
  private knock(at: number, from: number, to: number, seconds: number, level: number): void {
    const { ctx, out } = this, tone = ctx.createOscillator(), gain = ctx.createGain();
    tone.frequency.setValueAtTime(from, at);
    tone.frequency.exponentialRampToValueAtTime(to, at + seconds * .6);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level, at + .006);
    gain.gain.exponentialRampToValueAtTime(.001, at + seconds);
    tone.connect(gain).connect(out);
    tone.start(at);
    tone.stop(at + seconds + .02);
    tone.onended = () => gain.disconnect();
  }

  private burst(at: number, type: BiquadFilterType, from: number, to: number, seconds: number, level: number): void {
    const { ctx, out } = this, src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    src.buffer = this.noise;
    filter.type = type;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + seconds);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(level, at + .004);
    gain.gain.exponentialRampToValueAtTime(.001, at + seconds);
    src.connect(filter).connect(gain).connect(out);
    src.start(at, Math.random() * Math.max(0, this.noise.duration - seconds - .05), seconds + .05);
    src.onended = () => gain.disconnect();
  }

  hush(tau = .05): void {
    this.on = false;
    for (const loop of [this.body, this.throat, this.air, this.roar]) {
      loop.gain.gain.cancelScheduledValues(this.ctx.currentTime);
      loop.gain.gain.setTargetAtTime(0, this.ctx.currentTime, tau);
    }
  }
}

const BODY = .36, THROAT = .19, AIR = .058, ROAR = .16;
