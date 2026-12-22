export interface CrowdSound {
  level: number;
  pan: number;
  reaction: number;
}

export class RallyCrowd {
  private readonly level: GainNode;
  private readonly tone: BiquadFilterNode;
  private readonly pan: StereoPannerNode;
  private loop?: AudioBufferSourceNode;
  private burst?: AudioBufferSourceNode;
  private excited = false;

  static async load(ctx: BaseAudioContext, master: GainNode) {
    const read = async (name: string) => {
      const response = await fetch('/assets/audio/fafe-' + name + '.mp3');
      if (!response.ok) throw new Error('Fafe sound HTTP ' + response.status);
      return ctx.decodeAudioData(await response.arrayBuffer());
    };
    const [crowd, jump] = await Promise.all([read('crowd'), read('jump')]);
    return new RallyCrowd(ctx, master, crowd, jump);
  }

  constructor(private readonly ctx: BaseAudioContext, master: GainNode,
    private readonly crowd: AudioBuffer, private readonly jump: AudioBuffer) {
    this.level = ctx.createGain();
    this.level.gain.value = 0;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.Q.value = -.5;
    this.pan = ctx.createStereoPanner();
    this.tone.connect(this.pan).connect(this.level).connect(master);
  }

  update({ level, pan, reaction }: CrowdSound): void {
    if (level < .002) return this.stop();
    const { ctx } = this;
    const now = ctx.currentTime;
    if (!this.loop) {
      this.loop = ctx.createBufferSource();
      this.loop.buffer = this.crowd;
      this.loop.loop = true;
      this.loop.connect(this.tone);
      this.loop.start(now, now % this.crowd.duration);
    }
    if (reaction > .25 && !this.excited) {
      this.excited = true;
      this.burst?.stop();
      this.burst = ctx.createBufferSource();
      this.burst.buffer = this.jump;
      this.burst.connect(this.tone);
      this.burst.start(now);
    }
    if (reaction < .06) this.excited = false;
    this.tone.frequency.setTargetAtTime(1100 + 9600 * level, now, .065);
    this.pan.pan.setTargetAtTime(pan, now, .075);
    const volume = this.level.gain;
    volume.cancelScheduledValues(now);
    volume.setTargetAtTime(level * (.94 + .23 * reaction), now, .05);
    volume.setTargetAtTime(0, now + .22, .09);
  }

  stop(): void {
    if (!this.loop) return;
    const now = this.ctx.currentTime;
    this.level.gain.cancelScheduledValues(now);
    this.level.gain.setTargetAtTime(0, now, .018);
    this.loop.stop(now + .1);
    this.burst?.stop(now + .1);
    this.loop = this.burst = undefined;
    this.excited = false;
  }
}
