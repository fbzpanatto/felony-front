import { RallyCrowd } from './rally-crowd';

describe('Rally crowd audio', () => {
  for (const rate of [44100,48000]) {
    it('grows on approach, starts one roar per jump and goes silent on pause at ' + rate + ' Hz', async () => {
      const ctx = new OfflineAudioContext(2, Math.round(rate * 1.2), rate);
      const master = ctx.createGain();
      master.connect(ctx.destination);
      const crowd = await RallyCrowd.load(ctx, master);
      const source = spyOn(ctx,'createBufferSource').and.callThrough();
      const steps = [
        { level: .13, pan: -.5, reaction: 0 },
        { level: .85, pan: .1, reaction: 0 },
        { level: .85, pan: .1, reaction: 0 },
        { level: .95, pan: 0, reaction: 1 },
        { level: .95, pan: 0, reaction: 1 },
        { level: .95, pan: 0, reaction: .9 },
      ];
      const pauses = steps.map((_,i) => ctx.suspend(.15 * (i+1)));
      crowd.update(steps[0]);
      const rendered = ctx.startRendering();
      for (let i = 0; i < pauses.length; i++) {
        await pauses[i];
        if (i + 1 < steps.length) crowd.update(steps[i+1]);
        else crowd.stop();
        await ctx.resume();
      }
      expect(source).toHaveBeenCalledTimes(2);
      const data = (await rendered).getChannelData(0);
      function rms(from: number, to: number) {
        let sum = 0;
        const part = data.subarray(Math.round(from*rate),Math.round(to*rate));
        for (const x of part) sum += x*x;
        return Math.sqrt(sum / part.length);
      }
      expect(rms(.32,.44)).toBeGreaterThan(rms(.06,.14) * 2);
      expect(rms(.55,.82)).toBeGreaterThan(rms(.32,.44) * 1.2);
      expect(rms(1.04,1.18)).toBe(0);
    });
  }
});
