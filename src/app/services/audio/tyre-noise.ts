import { mulberry32 } from '../../models/utils';

export interface TyreSound {
  readonly side: number;
  readonly soil: boolean;
  readonly intensity: number;
}

function texture(ctx: BaseAudioContext, soil: boolean): AudioBuffer {
  const hz = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, Math.round(hz * 2.3), hz);
  const out = buffer.getChannelData(0);
  const random = mulberry32(soil ? 1042 : 639);
  const smooth = (frequency: number) => 1 - Math.exp(-2 * Math.PI * frequency / hz);
  const bass = smooth(170), mid = smooth(soil ? 1100 : 670), high = smooth(soil ? 5800 : 3200);
  const decay = Math.exp(-1 / (hz * (soil ? .004 : .024)));
  let low = 0, body = 0, treble = 0, grain = 0, swish = 0, brush = 0;
  for (let i = 0; i < out.length; i++) {
    const white = random() * 2 - 1;
    low += bass * (white - low);
    body += mid * (white - body);
    treble += high * (white - treble);
    if (random() < (soil ? 125 : 32) / hz) grain = random() ** 2;
    grain *= decay;
    swish += (grain - swish) * (soil ? .45 : .012);
    brush += high * (treble - brush);
    const tread = low * (soil ? 1.65 : 1.45) + (body - low) * (.42 + swish);
    const scrape = soil ? (treble - body) * (.13 + swish * 1.12) : (brush - body) * (.29 + swish * 1.1);
    const fade = Math.min(1, i / 128, (out.length - i - 1) / 128);
    out[i] = Math.tanh(tread + scrape) * fade;
  }
  return buffer;
}

export class TyreNoise {
  private readonly buffers = new Map<boolean, AudioBuffer>();
  private readonly voices = new Map<number, { gain: GainNode; source: AudioBufferSourceNode; pan: StereoPannerNode }>();

  constructor(private readonly ctx: BaseAudioContext, private readonly master: GainNode) {}

  private voice(index: number, soil: boolean) {
    const { ctx, master } = this;
    const buffer = this.buffers.get(soil) ?? texture(ctx, soil);
    this.buffers.set(soil, buffer);
    const source = ctx.createBufferSource(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
    source.buffer = buffer;
    source.loop = true;
    gain.gain.value = 0;
    source.connect(gain).connect(pan).connect(master);
    source.start(ctx.currentTime, index * .247);
    const voice = { source, gain, pan };
    this.voices.set(index, voice);
    return voice;
  }

  update(wheels: readonly TyreSound[], speed: number): void {
    const now = this.ctx.currentTime;
    for (let i = 0; i < wheels.length; i++) {
      const w = wheels[i];
      if (!w.intensity) continue;
      const key = i * 2 + Number(w.soil);
      const { source, gain, pan } = this.voices.get(key) ?? this.voice(key, w.soil);
      pan.pan.value = -.65 * w.side;
      source.playbackRate.setTargetAtTime(.63 + Math.min(1.25, speed / 32), now, .045);
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(.5 * w.intensity, now, .012);
      // Release even if the browser stops sending frames while the tab is hidden.
      gain.gain.setTargetAtTime(0, now + .075, .025);
    }
    for (const [key, voice] of this.voices) {
      const w = wheels[key >> 1];
      if (w?.intensity && Number(w.soil) === (key & 1)) continue;
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setTargetAtTime(0, now, .02);
      voice.source.stop(now + .12);
      this.voices.delete(key);
    }
  }

  stop(): void {
    this.update([], 0);
  }
}
