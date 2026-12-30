import { storm } from '../graphics/storm';

/**
 * Six recorded thunders, cut at the silences between them and otherwise untouched, as the owner asked: no filter, no change of pitch.
 * "Som de Trovão - Efeito Sonoro Grátis e Sem Copyright" by Adriano Anjos, youtube.com/watch?v=00U4jkuG7mQ.
 * `gain` only brings them to the same loudness.
 */
export const TAKES = [
  { file: 1, gain: .8, near: true, far: false },
  { file: 2, gain: 1.4, near: false, far: true },
  { file: 3, gain: 3, near: false, far: true },
  { file: 4, gain: 1.4, near: true, far: false },
  { file: 5, gain: 1, near: true, far: false },
  { file: 6, gain: 1.1, near: true, far: true },
] as const;
/** Beyond this a strike uses a far take, m. */
const CLOSE = 1100;
/** Thunders that may sound at once. One more and the oldest bows out. */
const VOICES = 2;
/** The recordings end while they still hiss a little, so the end is faded, s. */
const TAIL = 1.5;

/** The thunder of the storm. It waits for its distance. */
export class ThunderSound {
  private readonly out: GainNode;
  /** Still packed: unpacked, all of them would take 40 MB. */
  private files?: Promise<ArrayBuffer[]>;
  private last = -1;
  private readonly voices = new Set<{ src: AudioBufferSourceNode; gain: GainNode }>();

  constructor(private readonly ctx: AudioContext, world: AudioNode) {
    this.out = ctx.createGain();
    this.out.connect(world);
  }

  update(level: number): void {
    this.out.gain.setTargetAtTime(level, this.ctx.currentTime, .05);
    if (level && storm.brewing) this.files ??= load();
    for (const { wait, far } of storm.thunder.splice(0)) if (level) void this.roll(far, this.ctx.currentTime + wait);
  }

  hush(): void {
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, .06);
  }

  private async roll(far: number, when: number): Promise<void> {
    const { ctx, voices } = this, fit = TAKES.map((_, i) => i).filter(i => i !== this.last && TAKES[i][far < CLOSE ? 'near' : 'far']);
    const take = this.last = fit[Math.floor(Math.random() * fit.length)];
    try {
      const file = (await (this.files ??= load()))[take], buffer = await ctx.decodeAudioData(file.slice(0));
      const start = Math.max(when, ctx.currentTime), end = start + buffer.duration, src = ctx.createBufferSource(), gain = ctx.createGain(), loud = TAKES[take].gain / (1 + far / 3500);
      src.buffer = buffer;
      gain.gain.setValueAtTime(loud, start);
      gain.gain.setValueAtTime(loud, end - TAIL);
      gain.gain.linearRampToValueAtTime(0, end);
      src.connect(gain).connect(this.out);
      src.start(start);
      const voice = { src, gain };
      voices.add(voice);
      src.onended = () => {
        gain.disconnect();
        voices.delete(voice);
      };
      if (voices.size > VOICES) this.bow([...voices][0], start);
    } catch (error) {
      console.warn('[Thunder] could not be played', error);
    }
  }

  /** Lets the oldest thunder go as the new one comes in. */
  private bow(voice: { src: AudioBufferSourceNode; gain: GainNode }, at: number): void {
    const { src, gain } = voice;
    this.voices.delete(voice);
    gain.gain.cancelScheduledValues(at);
    gain.gain.setTargetAtTime(0, at, .5);
    src.stop(at + 2.5);
  }
}

async function load(): Promise<ArrayBuffer[]> {
  return Promise.all(TAKES.map(async ({ file }) => {
    const response = await fetch(`/assets/audio/thunder/${file}.mp3`);
    if (!response.ok) throw new Error(`Thunder ${file} HTTP ${response.status}`);
    return response.arrayBuffer();
  }));
}
