import { DriftEngine, slideStrain, type DriftLevels } from './drift-engine';
import type { ProceduralEngineTelemetry } from './procedural-engine';

describe('Engine in a drift', () => {
  const levels: DriftLevels = { volume: 1, force: 1, revs: 1, grit: 1, bass: 1, pops: 0, angle: 35, speed: 70, scream: { level: 0, rough: 0, cut: 0, grip: 0, from: .85 }, gear: { bang: 0, clunk: 0, cut: 0 } };
  const drive = { id: 'a', vehicle: 'bavarian', rpm: 6000, load: .4, gear: 3, trial: 0, simulationSeconds: 1 } as ProceduralEngineTelemetry;

  it('needs angle and speed together and ignores reversing', () => {
    expect(slideStrain(.02, 90, 35, 70)).toBe(0);
    expect(slideStrain(.6, 10, 35, 70)).toBe(0);
    expect(slideStrain(-.62, 80, 35, 70)).toBeCloseTo(1, 1);
    expect(slideStrain(.35, 80, 35, 70)).toBeGreaterThan(slideStrain(.35, 40, 35, 70));
    expect(slideStrain(Math.PI, 80, 35, 70)).toBe(0);
  });

  /** Plays a 200 Hz tone through the drift engine after one second of the same slide. */
  async function play(slide: number, set = levels) {
    const ctx = new OfflineAudioContext(1, 24000, 24000), tone = ctx.createOscillator(), quiet = ctx.createGain();
    quiet.gain.value = .25;
    tone.frequency.value = 200;
    tone.connect(quiet).connect(ctx.destination);
    tone.start();
    const engine = new DriftEngine(ctx, quiet, ctx.destination, ctx.createBuffer(1, 48000, 24000));
    let sample: ProceduralEngineTelemetry | undefined;
    for (let i = 0; i < 60; i++) sample = engine.update(1 / 60, drive, slide, 80, 8000, set);
    const wave = (await ctx.startRendering()).getChannelData(0).slice(12000);
    return { sample: sample!, loud: Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length) };
  }

  it('strains and gets louder in a slide, and leaves the engine alone with grip', async () => {
    const grip = await play(0), slide = await play(.65), off = await play(.65, { ...levels, volume: 0, force: 0, revs: 0, grit: 0, bass: 0 });
    expect(grip.sample.rpm).toBe(6000);
    expect(grip.sample.load).toBe(.4);
    expect(grip.loud).toBeCloseTo(.25 / Math.SQRT2, 2);
    expect(slide.sample.rpm).toBeGreaterThan(6200);
    expect(slide.sample.load).toBeGreaterThan(.8);
    expect(slide.loud).toBeGreaterThan(1.7 * grip.loud);
    expect(off.sample.rpm).toBe(6000);
    expect(off.loud).toBeCloseTo(grip.loud, 2);
    expect(drive.rpm).toBe(6000);
  });
});
