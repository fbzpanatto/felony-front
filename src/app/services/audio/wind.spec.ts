import { WindSound, type Airflow } from './wind';

describe('Wind sound', () => {
  const levels = { volume: 1, from: 45, low: 1, high: 1, whistle: 1, gust: 1, side: 1 };

  /** Loudness of each ear once the wind has settled. */
  async function ears(flow: Partial<Airflow>, set: Partial<typeof levels> = {}): Promise<[number, number]> {
    const ctx = new OfflineAudioContext(2, 24000 * 2, 24000);
    new WindSound(ctx, ctx.destination).update({ kmh: 100, slide: 0, nitro: 0, tunnel: false, ...flow }, { ...levels, ...set });
    const sound = await ctx.startRendering();
    return [0, 1].map(side => Math.sqrt(sound.getChannelData(side).slice(24000).reduce((sum, v) => sum + v * v, 0) / 24000)) as [number, number];
  }

  it('is silent when slow and grows with speed', async () => {
    const [slow] = await ears({ kmh: 40 }), [middle] = await ears({ kmh: 80 }), [fast] = await ears({ kmh: 160 });
    expect(slow).toBeLessThan(1e-4);
    expect(middle).toBeGreaterThan(.005);
    expect(fast).toBeGreaterThan(2 * middle);
  });

  it('comes from the side that meets the air in a slide', async () => {
    const [left, right] = await ears({ slide: -.7 });
    expect(left).toBeGreaterThan(1.5 * right);
    const flat = await ears({ slide: -.7 }, { side: 0 });
    expect(flat[0] / flat[1]).toBeCloseTo(1, 0);
  });
});
