import { playTrafficHorn } from './sfx';

const HELI_RANGE = 320;
const HELI_PEAK = 0.48;
const ROTOR_HZ = 11;
const CITY_GAIN = 0.05;
const HORN_MIN_GAP = 4;
const HORN_MAX_GAP = 11;

export interface PursuitAmbienceState {
  heliDist: number;
  heliPan: number;
  driving: boolean;
  heat01: number;
}

export class PursuitAmbience {
  private readonly heliGain: GainNode;
  private readonly heliFilter: BiquadFilterNode;
  private readonly heliPan: StereoPannerNode;
  private readonly cityGain: GainNode;
  private hornIn = HORN_MIN_GAP;

  constructor(private readonly ctx: AudioContext, private readonly master: GainNode, noise: AudioBuffer) {
    this.heliPan = ctx.createStereoPanner();
    this.heliPan.connect(master);
    this.heliGain = ctx.createGain();
    this.heliGain.gain.value = 0;
    this.heliGain.connect(this.heliPan);

    const chop = ctx.createGain();
    chop.gain.value = 0.38;
    const lfo = ctx.createOscillator();
    lfo.setPeriodicWave(ctx.createPeriodicWave(
      new Float32Array([0, 0.52, 0.28, 0.14, 0.06]),
      new Float32Array(5),
    ));
    lfo.frequency.value = ROTOR_HZ;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 0.62;
    lfo.connect(lfoDepth);
    lfoDepth.connect(chop.gain);
    lfo.start();

    this.heliFilter = ctx.createBiquadFilter();
    this.heliFilter.type = 'lowpass';
    this.heliFilter.frequency.value = 220;
    this.heliFilter.Q.value = 0.8;
    const heliSrc = ctx.createBufferSource();
    heliSrc.buffer = noise;
    heliSrc.loop = true;
    heliSrc.connect(this.heliFilter);

    const rumble = ctx.createOscillator();
    rumble.type = 'triangle';
    rumble.frequency.value = ROTOR_HZ * 8;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0.18;
    rumble.connect(rumbleGain);
    rumbleGain.connect(this.heliFilter);

    this.heliFilter.connect(chop);
    chop.connect(this.heliGain);
    heliSrc.start();
    rumble.start();

    const cityFilter = ctx.createBiquadFilter();
    cityFilter.type = 'lowpass';
    cityFilter.frequency.value = 380;
    this.cityGain = ctx.createGain();
    this.cityGain.gain.value = 0;
    const citySrc = ctx.createBufferSource();
    citySrc.buffer = noise;
    citySrc.loop = true;
    citySrc.playbackRate.value = 0.37;
    citySrc.connect(cityFilter);
    cityFilter.connect(this.cityGain);
    this.cityGain.connect(master);
    citySrc.start();
  }

  update(dt: number, s: PursuitAmbienceState): void {
    const t = this.ctx.currentTime;
    const near = Number.isFinite(s.heliDist) ? Math.max(0, 1 - s.heliDist / HELI_RANGE) : 0;
    this.heliGain.gain.setTargetAtTime(HELI_PEAK * near * near, t, 0.25);
    this.heliFilter.frequency.setTargetAtTime(220 + 980 * near, t, 0.25);
    this.heliPan.pan.setTargetAtTime(s.heliPan * 0.8, t, 0.1);

    this.cityGain.gain.setTargetAtTime(s.driving ? CITY_GAIN * (1 - 0.4 * s.heat01) : 0, t, 0.6);

    if (!s.driving) return;
    this.hornIn -= dt;
    if (this.hornIn > 0) return;
    this.hornIn = HORN_MIN_GAP + Math.random() * (HORN_MAX_GAP - HORN_MIN_GAP);
    playTrafficHorn(this.ctx, this.master, 62 + Math.random() * 28, Math.random());
  }

  mute(): void {
    const t = this.ctx.currentTime;
    this.heliGain.gain.setTargetAtTime(0, t, 0.03);
    this.cityGain.gain.setTargetAtTime(0, t, 0.03);
  }
}
