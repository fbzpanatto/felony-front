import { GearShift } from './gear-shift';

describe('Gear change sound', () => {
  /** Plays a steady tone as the engine, changes gear after half a second, and returns the level of every 10 ms. */
  async function play(from: number, to: number, set = { bang: 1, clunk: 1, cut: 1 }, tone = .2) {
    const ctx = new OfflineAudioContext(1, 24000, 24000), engine = ctx.createGain(), source = ctx.createConstantSource(), noise = ctx.createBuffer(1, 48000, 24000);
    noise.getChannelData(0).forEach((_, i, all) => { all[i] = Math.sin(i * i * .37); });
    source.offset.value = tone;
    source.connect(engine).connect(ctx.destination);
    source.start();
    const shift = new GearShift(ctx, engine.gain, ctx.destination, noise);
    expect(shift.update(from, 1, set)).toBe(0);
    let turn = 0;
    void ctx.suspend(.5).then(() => { turn = shift.update(to, 1, set); return ctx.resume(); });
    const wave = (await ctx.startRendering()).getChannelData(0);
    return { turn, at: (seconds: number) => wave.slice(seconds * 24000, seconds * 24000 + 240).reduce((most, v) => Math.max(most, Math.abs(v)), 0) };
  }

  it('drops the engine, bangs and gives it back', async () => {
    const quiet = await play(1, 2, { bang: 0, clunk: 0, cut: 1 });
    expect(quiet.turn).toBe(1);
    expect(quiet.at(.4)).toBeCloseTo(.2, 2);
    expect(quiet.at(.55)).toBeLessThan(.05);
    expect(quiet.at(.95)).toBeCloseTo(.2, 1);
    const loud = await play(1, 2);
    expect(loud.at(.55)).toBeGreaterThan(.3);
    expect(loud.at(.55)).toBeLessThan(.6);
  });

  it('keeps the engine through a downshift and stays silent without a change', async () => {
    const down = await play(3, 2, { bang: 0, clunk: 0, cut: 1 }), same = await play(2, 2);
    expect(down.turn).toBe(-1);
    expect(down.at(.55)).toBeCloseTo(.2, 2);
    expect(same.turn).toBe(0);
    expect(same.at(.55)).toBeCloseTo(.2, 2);
  });
});
