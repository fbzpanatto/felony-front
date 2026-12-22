import { TyreNoise } from './tyre-noise';

describe('Interlagos tyre noise', () => {
  for (const rate of [44100, 48000]) {
    async function sample(soil: boolean, side: number, speed: number) {
      const ctx = new OfflineAudioContext(2, Math.floor(rate / 2), rate);
      const master = ctx.createGain();
      master.connect(ctx.destination);
      const tyres = new TyreNoise(ctx, master);
      tyres.update([{ side, soil, intensity: 1 }], speed);
      const rendered = await ctx.startRendering();
      return [0, 1].map(i => {
        const channel = rendered.getChannelData(i);
        let energy = 0, difference = 0;
        for (let j = 1; j < .075 * rate; j++) {
          energy += channel[j] ** 2;
          difference += (channel[j] - channel[j - 1]) ** 2;
        }
        expect(channel.subarray(Math.ceil(.38 * rate)).every(x => Math.abs(x) < .00001)).toBeTrue();
        return { energy, brightness: difference / energy };
      });
    }

    it(`separates grass and dirt by side, texture and speed at ${rate} Hz`, async () => {
      const grass = await sample(false, 1, 24);
      const soil = await sample(true, -1, 24);
      const slow = await sample(false, 1, 6);
      expect(grass[0].energy).toBeGreaterThan(grass[1].energy * 2);
      expect(soil[1].energy).toBeGreaterThan(soil[0].energy * 2);
      expect(soil[1].brightness).toBeGreaterThan(grass[0].brightness);
      expect(grass[0].brightness).toBeGreaterThan(slow[0].brightness);
    });
  }

  it('stops all wheels when paused and supports a new start', async () => {
    const ctx = new OfflineAudioContext(2, 24000, 48000);
    const master = ctx.createGain();
    master.connect(ctx.destination);
    const noise = new TyreNoise(ctx, master);
    const wheels = [1, -1, 1, -1].map((side, i) => ({ side, soil: i > 1, intensity: .8 }));
    noise.update(wheels, 24);
    const pause = ctx.suspend(.035);
    const resume = ctx.suspend(.22);
    const rendered = ctx.startRendering();
    await pause;
    noise.stop();
    await ctx.resume();
    await resume;
    noise.update(wheels, 24);
    await ctx.resume();
    const data = (await rendered).getChannelData(0);
    expect(data.subarray(8300, 10000).every(x => x === 0)).toBeTrue();
    expect(data.subarray(11500, 13500).some(x => Math.abs(x) > .01)).toBeTrue();
  });
});
