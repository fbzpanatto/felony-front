import { paintBolts } from './lightning';

describe('Lightning', () => {
  it('paints bolts that reach from the cloud to the ground, with a glow around the channel', () => {
    const page = paintBolts().image as HTMLCanvasElement, pen = page.getContext('2d')!, kinds = 4, wide = page.width / kinds;
    for (let kind = 0; kind < kinds; kind++) {
      const { data } = pen.getImageData(kind * wide, 0, wide, page.height);
      let bare = 0, core = 0, glow = 0;
      for (let y = 0; y < page.height; y++) {
        let best = 0;
        for (let x = 0; x < wide; x++) {
          const at = 4 * (y * wide + x);
          best = Math.max(best, data[at]);
          core += +(data[at] > 90);
          glow += +(data[at + 1] > 12);
        }
        bare += +(best < 90);
      }
      expect(bare).withContext(`rows of bolt ${kind} without a channel`).toBeLessThan(page.height * .02);
      expect(glow).toBeGreaterThan(core);
    }
  });
});
