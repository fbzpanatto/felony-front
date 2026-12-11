import { loadMusicSamples, musicStepSeconds, playMusicStep, PURSUIT_STEPS_PER_TRACK } from './music';

describe('Pursuit music', () => {
  it('accelerates smoothly from 122 to 142 BPM', () => {
    const bpm = (heat: number) => 15 / musicStepSeconds(heat);
    expect(bpm(0)).toBeCloseTo(122);
    expect(bpm(0.5)).toBeCloseTo(132);
    expect(bpm(1)).toBeCloseTo(142);
  });

  it('keeps the downbeat audible through each handoff, including the playlist wrap', async () => {
    const rate = 44100;
    const duration = musicStepSeconds(1);
    const stepsPerWindow = 32;
    const transitionSteps = [1, 2, 3, 4, 5, 6].map(track => track * PURSUIT_STEPS_PER_TRACK);
    const ctx = new OfflineAudioContext(2,
      Math.ceil(rate * (transitionSteps.length * stepsPerWindow * duration + 0.5)), rate);
    const samples = await loadMusicSamples(ctx);

    const starts = transitionSteps.map((transition, window) => {
      const start = 0.01 + window * stepsPerWindow * duration;
      for (let step = 0; step < stepsPerWindow; step++) {
        playMusicStep(ctx, ctx.destination, samples, transition - 16 + step, 1, start + step * duration);
      }
      return Math.round((start + 16 * duration) * rate);
    });

    const render = await ctx.startRendering();
    const left = render.getChannelData(0);
    const right = render.getChannelData(1);
    for (const channel of [left, right]) {
      const peak = channel.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
      expect(peak).toBeGreaterThan(0.1);
      expect(peak).toBeLessThan(1);
    }
    for (const start of starts) {
      const downbeat = left.subarray(start, start + Math.round(rate * 0.06));
      expect(downbeat.some(sample => Math.abs(sample) > 0.1)).toBeTrue();
    }
    const barLength = Math.round(rate * duration * 16);
    const arrivals = starts.map(start => left.subarray(start, start + barLength));
    arrivals.forEach((arrival, index) => {
      const next = arrivals[(index + 1) % arrivals.length];
      expect(arrival.some((sample, i) => Math.abs(sample - next[i]) > 0.08)).toBeTrue();
    });
  });
});
