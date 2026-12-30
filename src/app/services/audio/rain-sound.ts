import { mulberry32 } from '../../models/utils';
import { loopedNoise } from './sfx';

/** Long enough that nobody hears it come round, s. */
const LOOP = 13;
/** What both ears share. The recording has a correlation of .56 between them. */
const SHARED = Math.sqrt(.56);
/** Poles of a filter that turns white noise into noise with the same energy in every octave (Paul Kellet, 44.1 to 48 kHz). */
const PINK = [[.99765, .099046], [.963, .2965164], [.57, 1.0526913]] as const;

/** A steady fall over open ground: no single drop stands out, it only swells and eases by about a decibel. */
function falling(ctx: BaseAudioContext): AudioBuffer {
  const { sampleRate } = ctx, length = Math.round(LOOP * sampleRate), buffer = ctx.createBuffer(2, length, sampleRate), random = mulberry32(83);
  const white = (): Float32Array => Float32Array.from({ length }, () => random() + random() + random() + random() - 2), both = white(), turn = 2 * Math.PI / length;
  for (let side = 0; side < 2; side++) {
    const out = buffer.getChannelData(side), own = white(), poles = PINK.map(() => 0);
    // The first lap only fills the filter, so the end of the loop runs into its start.
    for (let i = -length; i < length; i++) {
      const at = (i + length) % length, input = SHARED * both[at] + Math.sqrt(1 - SHARED ** 2) * own[at];
      let sum = .1848 * input;
      for (let p = 0; p < PINK.length; p++) sum += poles[p] = PINK[p][0] * poles[p] + PINK[p][1] * input;
      if (i >= 0) out[i] = .16 * sum * (1 + .1 * Math.sin(2 * turn * i + side) + .07 * Math.sin(5 * turn * i - 2 * side));
    }
  }
  return buffer;
}

/** Rain on the road and water under the tyres. The curve follows the recording the owner chose (youtube.com/watch?v=PDkYZ35aE7c), whose audio may not be used. */
export class RainSound {
  private readonly fall: ReturnType<typeof loopedNoise>;
  private readonly tyres: ReturnType<typeof loopedNoise>;
  private readonly weight: BiquadFilterNode;

  constructor(private readonly ctx: BaseAudioContext, world: AudioNode) {
    const noise = falling(ctx), band = (type: BiquadFilterType, hz: number, q: number, db = 0) => {
      const node = ctx.createBiquadFilter();
      node.type = type;
      node.frequency.value = hz;
      node.Q.value = q;
      node.gain.value = db;
      return node;
    };
    const top = band('highshelf', 2708, 0, -8), air = band('lowpass', 9220, -3.4);
    this.weight = band('lowshelf', 260, 0);
    top.connect(air).connect(this.weight).connect(world);
    this.fall = loopedNoise(ctx, noise, 'highpass', 39, top, -9.8);
    this.tyres = loopedNoise(ctx, noise, 'bandpass', 1500, world, .5);
  }

  /** @param turn how fast the wheels turn, 0 to 1.3. @param heavy 0 for plain rain, 1 for a downpour, which is louder and lower. */
  update(level: number, turn: number, heavy: number): void {
    const now = this.ctx.currentTime;
    this.fall.gain.gain.setTargetAtTime((.3 + .24 * heavy) * level, now, .25);
    this.weight.gain.setTargetAtTime(3 * heavy, now, .25);
    this.tyres.gain.gain.setTargetAtTime((.13 + .05 * heavy) * level * turn, now, .15);
  }

  hush(): void {
    for (const loop of [this.fall, this.tyres]) loop.gain.gain.setTargetAtTime(0, this.ctx.currentTime, .03);
  }
}
