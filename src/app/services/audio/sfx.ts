interface ArpeggioShape { step: number; peak: number; attack: number; decay: number; tail: number; delay?: number }

function playArpeggio(ctx: AudioContext, master: GainNode, freqs: number[], wave: OscillatorType, shape: ArpeggioShape) {
  const t = ctx.currentTime + (shape.delay ?? 0);
  freqs.forEach((f, i) => {
    const at = t + i * shape.step;
    const oo = ctx.createOscillator(), gg = ctx.createGain();
    oo.type = wave; oo.frequency.value = f;
    gg.gain.setValueAtTime(0.0001, at);
    gg.gain.exponentialRampToValueAtTime(shape.peak, at + shape.attack);
    gg.gain.exponentialRampToValueAtTime(0.001, at + shape.decay);
    oo.connect(gg); gg.connect(master);
    oo.start(at); oo.stop(at + shape.decay + shape.tail);
  });
}

export function makeNoise(ctx: AudioContext | null): AudioBuffer {
  if (!ctx) throw new Error('AudioContext not initialized');
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

export function loopedNoise(ctx: BaseAudioContext, buffer: AudioBuffer, type: BiquadFilterType, freq: number, out: AudioNode, q?: number) {
  const src = ctx.createBufferSource();
  src.buffer = buffer; src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  if (q !== undefined) filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  src.connect(filter); filter.connect(gain); gain.connect(out);
  src.start();
  return { src, filter, gain };
}

interface NoiseBurstShape {
  filter: BiquadFilterType;
  from: number;
  to: number;
  sweep: number;
  peak: number;
  decay: number;
  stop: number;
}

function playNoiseBurst(ctx: BaseAudioContext, master: AudioNode, noise: AudioBuffer, shape: NoiseBurstShape) {
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = shape.filter; f.frequency.setValueAtTime(shape.from, t);
  f.frequency.exponentialRampToValueAtTime(shape.to, t + shape.sweep);
  const g = ctx.createGain();
  g.gain.setValueAtTime(shape.peak, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + shape.decay);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t); src.stop(t + shape.stop);
  return g.gain;
}

export function playBlip(ctx: AudioContext, master: GainNode, type: string) {
  const t = ctx.currentTime;

  if (type === 'cash') {
    playArpeggio(ctx, master, [740, 988, 1319], 'triangle', { step: 0.07, peak: 0.2, attack: 0.01, decay: 0.22, tail: 0.02 });
    return;
  }

  if (type === 'checkpoint') {
    playArpeggio(ctx, master, [1046.5, 1568], 'triangle', { step: 0.09, peak: 0.34, attack: 0.008, decay: 0.3, tail: 0.02 });
    playArpeggio(ctx, master, [2093, 3136], 'sine', { step: 0.09, peak: 0.08, attack: 0.006, decay: 0.2, tail: 0.02 });
    return;
  }

  if (type === 'wave') {
    playArpeggio(ctx, master, [523, 659, 784, 1047], 'square', { step: 0.1, peak: 0.22, attack: 0.02, decay: 0.3, tail: 0.02 });
    return;
  }

  if (type === 'sticker') {
    const notes = [659.25, 783.99, 1046.5, 1318.51];
    playArpeggio(ctx, master, notes, 'triangle', { step: 0.076, peak: 0.16, attack: 0.012, decay: 0.33, tail: 0.03 });
    playArpeggio(ctx, master, notes.map(note => note * 2), 'sine', { step: 0.076, peak: 0.045, attack: 0.007, decay: 0.18, tail: 0.02 });
    return;
  }

  if (type === 'sticker-album-complete') {
    playArpeggio(ctx, master, [392, 523.25, 659.25, 783.99, 1046.5], 'triangle', {
      step: 0.115, peak: 0.22, attack: 0.016, decay: 0.29, tail: 0.03,
    });
    playArpeggio(ctx, master, [261.63, 392, 523.25, 659.25], 'sine', {
      step: 0, delay: 0.46, peak: 0.11, attack: 0.034, decay: 0.78, tail: 0.04,
    });
    return;
  }

  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.connect(g); g.connect(master);

  switch (type) {
    case 'bust':
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(420, t);
      o.frequency.exponentialRampToValueAtTime(70, t + 0.9);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.0);
      o.start(t); o.stop(t + 1.02); break;
    case 'chip':
      o.type = 'square';
      o.frequency.setValueAtTime(880 + Math.random() * 120, t);
      o.frequency.exponentialRampToValueAtTime(1500, t + 0.06);
      g.gain.setValueAtTime(0.10, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      o.start(t); o.stop(t + 0.09); break;
    case 'eat':
      o.type = 'square';
      o.frequency.setValueAtTime(220, t);
      o.frequency.exponentialRampToValueAtTime(1100, t + 0.18);
      g.gain.setValueAtTime(0.26, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.start(t); o.stop(t + 0.23); break;
    case 'alarm':
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(320, t);
      o.frequency.linearRampToValueAtTime(180, t + 0.35);
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      o.start(t); o.stop(t + 0.42); break;
    default:
      o.disconnect(); g.disconnect(); return;
  }
}


export function playGutter(ctx: AudioContext, master: GainNode, noise: AudioBuffer, power: number) {
  playNoiseBurst(ctx, master, noise, { filter: 'lowpass', from: 680, to: 85, sweep: .07, peak: .32*power, decay: .11, stop: .13 });
}

export function playTapeSnap(ctx: BaseAudioContext, master: GainNode, noise: AudioBuffer, power: number, side: number) {
  const pan = ctx.createStereoPanner();
  pan.pan.value = -Math.sign(side) * .65;
  pan.connect(master);
  playNoiseBurst(ctx, pan, noise, { filter: 'lowpass', from: 1180, to: 145, sweep: .04, peak: .45*power, decay: .09, stop: .1 });
  playNoiseBurst(ctx, pan, noise, { filter: 'bandpass', from: 4200, to: 950, sweep: .11, peak: .25*power, decay: .14, stop: .16 });
}

export function playScrape(ctx: BaseAudioContext, master: GainNode, noise: AudioBuffer, power: number, soil: boolean) {
  const pitch = .85 + Math.random() * .3;
  playNoiseBurst(ctx, master, noise, soil
    ? { filter: 'lowpass', from: 900 * pitch, to: 260, sweep: .16, peak: .3 * power, decay: .2, stop: .22 }
    : { filter: 'bandpass', from: 3400 * pitch, to: 2300 * pitch, sweep: .16, peak: .34 * power, decay: .2, stop: .22 });
}

export function playKerb(ctx: BaseAudioContext, master: GainNode, noise: AudioBuffer, power: number, side: number, front: boolean) {
  const pan = ctx.createStereoPanner();
  pan.pan.value = -Math.sign(side) * .62;
  pan.connect(master);
  const gain = playNoiseBurst(ctx, pan, noise, {
    filter: 'lowpass', from: front ? 830 : 560, to: 95, sweep: .038,
    peak: .39 * power, decay: .06, stop: .065,
  });
  gain.linearRampToValueAtTime(0, ctx.currentTime + .065);
}

export function playCrash(ctx: AudioContext, master: GainNode, noise: AudioBuffer, power: number) {
  const t = ctx.currentTime;
  const p = Math.min(1, power);

  playNoiseBurst(ctx, master, noise, { filter: 'lowpass', from: 2200, to: 220, sweep: 0.25, peak: 0.32 * p + 0.08, decay: 0.3, stop: 0.32 });

  const o = ctx.createOscillator(), og = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(120, t);
  o.frequency.exponentialRampToValueAtTime(38, t + 0.22);
  og.gain.setValueAtTime(0.4 * p, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
  o.connect(og); og.connect(master);
  o.start(t); o.stop(t + 0.27);
}

export function playWhoosh(ctx: AudioContext, master: GainNode, noise: AudioBuffer, power: number) {
  const t = ctx.currentTime;
  const p = Math.min(1, Math.max(0.2, power));
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 1.2;
  f.frequency.setValueAtTime(2600, t);
  f.frequency.exponentialRampToValueAtTime(420, t + 0.45);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, t);
  g.gain.exponentialRampToValueAtTime(0.3 * p, t + 0.07);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t); src.stop(t + 0.52);
}

export function playExplosion(ctx: AudioContext, master: GainNode, noise: AudioBuffer) {
  playNoiseBurst(ctx, master, noise, { filter: 'lowpass', from: 3200, to: 120, sweep: 0.7, peak: 0.5, decay: 0.8, stop: 0.82 });
}

export function playNitroBurst(ctx: AudioContext, master: GainNode, noise: AudioBuffer) {
  playNoiseBurst(ctx, master, noise, { filter: 'highpass', from: 2000, to: 8000, sweep: 0.3, peak: 0.595, decay: 0.3, stop: 0.4 });
}
