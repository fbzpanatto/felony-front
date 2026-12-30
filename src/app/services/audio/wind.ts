import { clamp, mulberry32 } from '../../models/utils';

const NOISE_S = 4.7, GUST_S = 11;
/** Speed above the start of the wind where every layer is open, km/h. */
const RANGE = 135;
/** Loudness of each layer at full flow, before the master volume. */
const LEVEL = { low: 1.7, body: .82, high: .115, whistle: 4.5 };

export interface WindLevels { volume: number; from: number; low: number; high: number; whistle: number; gust: number; side: number }
/** `slide` is the angle between nose and travel in rad, positive with the nose to the left. */
export interface Airflow { kmh: number; slide: number; nitro: number; tunnel: boolean }

/** Two unrelated channels, so the air sits around the head and not in one point. */
function air(ctx: BaseAudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(2, Math.round(NOISE_S * ctx.sampleRate), ctx.sampleRate), random = mulberry32(911);
  for (let side = 0; side < 2; side++) {
    const out = buffer.getChannelData(side);
    for (let i = 0; i < out.length; i++) out[i] = random() * 2 - 1;
  }
  return buffer;
}

/** Slow uneven push of the air, -1 to 1: long gusts with quick flutter on top. Its ends meet, so the loop is silent. */
function gusts(ctx: BaseAudioContext): AudioBuffer {
  const { sampleRate } = ctx, buffer = ctx.createBuffer(1, Math.round(GUST_S * sampleRate), sampleRate), out = buffer.getChannelData(0);
  const random = mulberry32(47);
  for (const [knots, weight] of [[9, .5], [38, .32], [112, .18]] as const) {
    const value = Array.from({ length: knots }, () => random() * 2 - 1);
    for (let i = 0; i < out.length; i++) {
      const at = i / out.length * knots, k = Math.floor(at), f = at - k, blend = f * f * (3 - 2 * f);
      out[i] += weight * (value[k] + (value[(k + 1) % knots] - value[k]) * blend);
    }
  }
  return buffer;
}

interface Layer { level: GainNode; flutter: GainNode; filter: BiquadFilterNode }

/** Air over a moving car: buffeting, rush over the body, hiss on the edges and a thin whistle by the window. */
export class WindSound {
  private readonly bus: GainNode;
  private readonly pan: StereoPannerNode;
  private readonly low: Layer;
  private readonly body: Layer;
  private readonly high: Layer;
  private readonly whistle: Layer;
  private readonly tones: readonly BiquadFilterNode[];
  private readonly noise: AudioBuffer;
  private readonly gust: AudioBuffer;

  constructor(private readonly ctx: BaseAudioContext, out: AudioNode) {
    this.noise = air(ctx);
    this.gust = gusts(ctx);
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.pan = ctx.createStereoPanner();
    this.bus.connect(this.pan).connect(out);
    this.low = this.layer('lowpass', 150, .7, .5, 0);
    this.body = this.layer('bandpass', 300, .38, 1, 3.1);
    this.high = this.layer('bandpass', 3000, .5, 1, 6.3);
    const second = ctx.createBiquadFilter();
    this.whistle = this.layer('bandpass', 1150, 34, .8, 8.2, second);
    this.tones = [this.whistle.filter, second];
    second.type = 'bandpass';
    second.Q.value = 26;
    const wander = ctx.createGain(), source = this.loop(this.gust, .8, 5);
    wander.gain.value = 160;
    source.connect(wander);
    for (const tone of this.tones) wander.connect(tone.detune);
  }

  private loop(buffer: AudioBuffer, rate: number, offset: number): AudioBufferSourceNode {
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = rate;
    source.start(0, offset % buffer.duration);
    return source;
  }

  private layer(type: BiquadFilterType, frequency: number, q: number, rate: number, offset: number, beside?: BiquadFilterNode): Layer {
    const { ctx } = this, filter = ctx.createBiquadFilter(), flutter = ctx.createGain(), level = ctx.createGain(), depth = ctx.createGain();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    level.gain.value = 0;
    depth.gain.value = 0;
    const source = this.loop(this.noise, rate, offset);
    source.connect(filter).connect(flutter);
    if (beside) source.connect(beside).connect(flutter);
    flutter.connect(level).connect(this.bus);
    this.loop(this.gust, .8 + .13 * offset / 3, offset).connect(depth).connect(flutter.gain);
    return { level, flutter: depth, filter };
  }

  update(wind: Airflow, set: WindLevels): void {
    const now = this.ctx.currentTime, flow = clamp((wind.kmh - set.from) / RANGE, 0, 1.3) + (wind.kmh > 8 ? .12 * wind.nitro : 0);
    const ease = (param: AudioParam, value: number, tau = .11) => param.setTargetAtTime(value, now, tau);
    // In a slide the air hits the flank: it gets louder, rougher and moves to that side.
    const cross = Math.abs(Math.sin(wind.slide)), rough = set.gust * (1 + .8 * cross);
    ease(this.bus.gain, set.volume * (1 + .45 * cross * Math.min(1, set.side)) * (wind.tunnel ? 1.12 : 1));
    ease(this.pan.pan, clamp(set.side * 1.05 * Math.sin(wind.slide), -.85, .85), .16);
    ease(this.low.level.gain, LEVEL.low * set.low * flow ** .8);
    ease(this.low.filter.frequency, 130 + 130 * flow);
    ease(this.low.flutter.gain, Math.min(.95, .62 * rough));
    ease(this.body.level.gain, LEVEL.body * flow ** .85);
    ease(this.body.filter.frequency, 240 + 420 * flow);
    ease(this.body.flutter.gain, Math.min(.9, .4 * rough));
    ease(this.high.level.gain, LEVEL.high * set.high * flow ** 1.5 * (wind.tunnel ? .8 : 1));
    ease(this.high.filter.frequency, 2300 + 1500 * Math.min(1, flow));
    ease(this.high.flutter.gain, Math.min(.85, .34 * rough));
    const thin = Math.max(0, flow - .42);
    ease(this.whistle.level.gain, LEVEL.whistle * set.whistle * thin ** 1.4, .3);
    ease(this.whistle.flutter.gain, Math.min(.95, .85 * rough));
    ease(this.tones[0].frequency, 820 + 520 * flow, .4);
    ease(this.tones[1].frequency, 1330 + 760 * flow, .4);
  }

  hush(tau = .03): void {
    this.bus.gain.setTargetAtTime(0, this.ctx.currentTime, tau);
  }
}
