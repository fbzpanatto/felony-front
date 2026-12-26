import { TunnelEcho } from './tunnel-echo';

describe('Tunnel echo', () => {
  const RATE = 48000;

  /** One click at 0.5 s, the way out at 1 s and a second click at 2.6 s. */
  async function render(enter: boolean) {
    const ctx = new OfflineAudioContext(2, RATE * 3, RATE);
    const source = ctx.createGain();
    source.connect(ctx.destination);
    const echo = new TunnelEcho(ctx, source, ctx.destination);
    const click = ctx.createBuffer(1, 480, RATE);
    click.getChannelData(0).forEach((_, i, data) => { data[i] = Math.sin(i * .15); });
    for (const at of [.5, 2.6]) {
      const node = ctx.createBufferSource();
      node.buffer = click;
      node.connect(source);
      node.start(at);
    }
    echo.set(enter);
    void ctx.suspend(1).then(() => { echo.set(false); return ctx.resume(); });
    const data = (await ctx.startRendering()).getChannelData(0);
    const between = (from: number, to: number) => data.slice(from * RATE, to * RATE);
    const energy = (from: number, to: number) => between(from, to).reduce((sum, v) => sum + v ** 2, 0);
    return { click: energy(.5, .51), tail: energy(.52, 1), ringOff: energy(1.1, 1.5), outside: energy(2.62, 3), peak: Math.max(...between(.5, 1).map(Math.abs)) };
  }

  it('rings inside, rings off on the way out and leaves the open road dry', async () => {
    const inside = await render(true), road = await render(false);
    expect(road.tail).toBe(0);
    expect(inside.tail).toBeGreaterThan(inside.click * .02);
    expect(inside.tail).toBeLessThan(inside.click);
    expect(inside.ringOff).toBeGreaterThan(0);
    expect(inside.outside).toBeLessThan(inside.tail / 1000);
    expect(inside.peak).toBeLessThan(1.5);
  });
});
