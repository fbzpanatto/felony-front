const TAIL_S = 1.6;
const SEND = 0.5;
const FADE_S = 0.12;
const SLAPS_S = [0.019, 0.037, 0.058];

/** Concrete tube: a few slaps off the walls, then a tail that darkens as it dies. */
function tunnelImpulse(ctx: BaseAudioContext): AudioBuffer {
  const length = Math.ceil(TAIL_S * ctx.sampleRate);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let side = 0; side < 2; side++) {
    const data = buffer.getChannelData(side);
    let level = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      level += (Math.random() * 2 - 1 - level) * (0.6 - 0.5 * t);
      data[i] = level * 10 ** (-3 * t);
    }
    SLAPS_S.forEach((at, k) => { data[Math.round((at + side * 0.003) * ctx.sampleRate)] += 2 / (k + 1); });
  }
  return buffer;
}

/** Echo of everything in the world while inside a tunnel. Only the send closes on the way out, so the tail rings off. */
export class TunnelEcho {
  private readonly send: GainNode;
  private inside = false;

  constructor(private readonly ctx: BaseAudioContext, source: AudioNode, out: AudioNode) {
    this.send = ctx.createGain();
    this.send.gain.value = 0;
    const lowCut = ctx.createBiquadFilter();
    lowCut.type = 'highpass';
    lowCut.frequency.value = 160;
    const walls = ctx.createConvolver();
    walls.buffer = tunnelImpulse(ctx);
    source.connect(this.send).connect(lowCut).connect(walls).connect(out);
  }

  set(inside: boolean): void {
    if (inside === this.inside) return;
    this.inside = inside;
    this.send.gain.setTargetAtTime(inside ? SEND : 0, this.ctx.currentTime, FADE_S);
  }
}
