import { RainSound } from './rain-sound';

const RATE = 48000, OCTAVES = [63, 125, 250, 500, 1000, 2000, 4000, 8000];
/** Median octave levels of the recording the owner chose, dB under the loudest. */
const RECORDED = [-5.7, -2.8, -.8, 0, 0, -2.4, -5.9, -9.8];
const loudness = (data: Float32Array) => Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length);

async function rain(level: number, turn: number, heavy: number): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, 5 * RATE, RATE);
  new RainSound(ctx, ctx.destination).update(level, turn, heavy);
  return ctx.startRendering();
}

async function octave(sound: AudioBuffer, hz: number): Promise<number> {
  const ctx = new OfflineAudioContext(1, sound.length, RATE), src = ctx.createBufferSource();
  src.buffer = sound;
  let node: AudioNode = src;
  for (let i = 0; i < 2; i++) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = hz;
    filter.Q.value = 1.2;
    node = node.connect(filter);
  }
  node.connect(ctx.destination);
  src.start();
  return 20 * Math.log10(loudness((await ctx.startRendering()).getChannelData(0).subarray(2 * RATE)));
}

describe('Rain sound', () => {
  it('has the colour, the width and the smoothness of the recording', async () => {
    const sound = await rain(1, 0, 0), levels = await Promise.all(OCTAVES.map(hz => octave(sound, hz))), top = Math.max(...levels);
    levels.forEach((level, i) => expect(Math.abs(level - top - RECORDED[i])).withContext(`${OCTAVES[i]} Hz: ${(level - top).toFixed(1)}`).toBeLessThan(1.8));
    const [left, right] = [0, 1].map(side => sound.getChannelData(side).subarray(2 * RATE));
    const together = left.reduce((sum, v, i) => sum + v * right[i], 0) / left.length / loudness(left) / loudness(right);
    expect(together).toBeCloseTo(.56, 1);
    const crests: number[] = [];
    for (let i = 0; i + 480 < left.length; i += 480) crests.push(left.subarray(i, i + 480).reduce((most, v) => Math.max(most, Math.abs(v)), 0) / loudness(left.subarray(i, i + 480)));
    expect(crests.sort((a, b) => a - b)[crests.length >> 1]).toBeLessThan(3.1);
  });

  it('gets louder in a downpour and with water under the tyres, and is silent without rain', async () => {
    const [none, plain, driven, heavy] = (await Promise.all([rain(0, 1, 1), rain(1, 0, 0), rain(1, 1, 0), rain(1, 0, 1)])).map(sound => loudness(sound.getChannelData(0).subarray(2 * RATE)));
    expect(none).toBe(0);
    expect(driven).toBeGreaterThan(plain);
    expect(heavy).toBeGreaterThan(1.5 * plain);
  });
});
