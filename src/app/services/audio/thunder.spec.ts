import { storm } from '../graphics/storm';
import { TAKES, ThunderSound } from './thunder';

const RATE = 48000;

describe('Thunder', () => {
  afterEach(() => storm.rest());

  it('plays the recordings exactly as they are, only louder or softer, after the wait of the distance', async () => {
    const ctx = new OfflineAudioContext(2, 6 * RATE, RATE), thunder = new ThunderSound(ctx as unknown as AudioContext, ctx.destination);
    storm.thunder.push({ wait: .5, far: 300 });
    thunder.update(1);
    expect(storm.thunder.length).toBe(0);
    const voices = thunder['voices'];
    for (let i = 0; i < 200 && !voices.size; i++) await new Promise(done => setTimeout(done, 20));
    expect(TAKES[thunder['last']].near).toBeTrue();
    const source = [...voices][0].src.buffer!, played = await ctx.startRendering(), gain = TAKES[thunder['last']].gain / (1 + 300 / 3500);
    for (const side of [0, 1]) {
      const from = source.getChannelData(side), to = played.getChannelData(side);
      let worst = 0;
      for (let i = 0; i < 5 * RATE; i++) worst = Math.max(worst, Math.abs(to[i + RATE / 2] - gain * from[i]));
      expect(worst).toBeLessThan(.002);
      expect(to.subarray(0, RATE / 2 - 1).every(value => value === 0)).toBeTrue();
    }
  });

  it('never lets more than two sound at once', async () => {
    const ctx = new OfflineAudioContext(2, RATE, RATE), thunder = new ThunderSound(ctx as unknown as AudioContext, ctx.destination), bow = spyOn(thunder as unknown as { bow(): void }, 'bow').and.callThrough();
    for (let i = 0; i < 5; i++) storm.thunder.push({ wait: i, far: 300 });
    thunder.update(1);
    for (let i = 0; i < 200 && bow.calls.count() < 3; i++) await new Promise(done => setTimeout(done, 20));
    expect(bow).toHaveBeenCalledTimes(3);
    expect(thunder['voices'].size).toBe(2);
  });

  it('has more than one recording for near and for far strikes', () => {
    expect(TAKES.filter(take => take.near).length).toBeGreaterThan(1);
    expect(TAKES.filter(take => take.far).length).toBeGreaterThan(1);
  });
});
