import { playKerb } from './sfx';

describe('Kerb audio', () => {
  async function impact(side: number, front: boolean) {
    const ctx = new OfflineAudioContext(2, 4800, 48000);
    const master = ctx.createGain();
    master.connect(ctx.destination);
    const noise = ctx.createBuffer(1, ctx.length, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.sin(i * .12);
    playKerb(ctx, master, noise, 1, side, front);
    const result = await ctx.startRendering();
    return [0, 1].map(i => {
      const channel = result.getChannelData(i);
      expect(channel.slice(3300).every(sample => sample === 0)).toBeTrue();
      return channel.reduce((sum, sample) => sum + sample ** 2, 0);
    });
  }

  it('places each hit on the correct side and gives the rear axle a darker thump', async () => {
    const left = await impact(1, true);
    const right = await impact(-1, true);
    const rear = await impact(-1, false);
    expect(left[0]).toBeGreaterThan(2 * left[1]);
    expect(right[1]).toBeGreaterThan(2 * right[0]);
    expect(rear[1]).toBeGreaterThan(0);
    expect(rear[1]).toBeLessThan(right[1]);
  });
});
