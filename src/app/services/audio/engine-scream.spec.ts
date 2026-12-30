import { EngineScream, abuse, type ScreamLevels } from './engine-scream';

describe('Screaming engine', () => {
  const full: ScreamLevels = { level: 1, rough: 1, cut: 0, grip: .7, from: .85 };

  it('suffers in a slide or flat out near the redline, never at ease', () => {
    expect(abuse(0, .3, .5, 1)).toBe(0);
    expect(abuse(0, 1, .6, 1)).toBe(0);
    expect(abuse(0, 1, .97, .7)).toBeCloseTo(.7, 2);
    expect(abuse(0, 1, .97, 0)).toBe(0);
    expect(abuse(1, .2, .5, 0)).toBe(1);
  });

  /** Plays a rough 150 Hz tone of this strength for two seconds and returns how loud the second one is. */
  async function play(strength: number, amount: number, set = full) {
    const ctx = new OfflineAudioContext(1, 48000, 24000), tone = ctx.createOscillator(), size = ctx.createGain();
    tone.type = 'sawtooth';
    tone.frequency.value = 150;
    size.gain.value = strength;
    const scream = new EngineScream(ctx, ctx.destination);
    tone.connect(size).connect(scream.input);
    tone.start();
    for (let t = .05; t < 1.9; t += .05) void ctx.suspend(t).then(() => { scream.update(.05, amount, 7000, 7200, set); return ctx.resume(); });
    const wave = (await ctx.startRendering()).getChannelData(0).slice(24000);
    return { loud: Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length), peak: wave.reduce((most, v) => Math.max(most, Math.abs(v)), 0) };
  }

  it('tells the camera when the limiter cuts, from the revs the slider asks for', () => {
    const at = (rpm: number, amount: number, from = .85) => {
      const ctx = new OfflineAudioContext(1, 128, 24000), scream = new EngineScream(ctx, ctx.destination);
      for (let i = 0; i < 24; i++) scream.update(1 / 60, amount, rpm, 8000, { ...full, from });
      return scream.limiter;
    };
    expect(at(7600, 1)).toBe(1);
    expect(at(7600, .2)).toBe(0);
    expect(at(5600, 1)).toBe(0);
    expect(at(5600, 1, .6)).toBe(1);
  });

  it('makes a weak engine scream as loud as a strong one', async () => {
    const weak = await play(.05, 1), strong = await play(.3, 1), silent = await play(.05, 0);
    expect(silent.loud).toBeLessThan(.001);
    expect(weak.loud).toBeGreaterThan(.05);
    expect(weak.loud / strong.loud).toBeGreaterThan(.7);
    expect(weak.loud / strong.loud).toBeLessThan(1.4);
  });

  it('never leaves the ceiling, with every slider at the top', async () => {
    const wild = await play(.6, 1, { level: 3, rough: 2, cut: 2, grip: 1, from: .85 });
    expect(wild.peak).toBeLessThanOrEqual(.951);
  });
});
