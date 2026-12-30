import { mountainRoute } from '../../challenges/mountain/campos-route';
import { loadTrack } from '../../challenges/mountain/mountain-tracks';
import { LeafSpots, roadBends } from './leaf-spots';

describe('Leaf spots of a mountain road', () => {
  for (const track of ['haruna', 'rastro'] as const) {
    it(`leaves most of ${track} clean and heaps the leaves in some places`, async () => {
      await loadTrack(track);
      const { sections } = mountainRoute(track, 'down'), spots = new LeafSpots(sections);
      const best: number[] = [];
      for (let at = 0; at < spots.span; at += 5) best.push(Math.max(spots.at(1, at), spots.at(-1, at)));
      const rich = best.filter(value => value > .4).length / best.length, clean = best.filter(value => value < .1).length / best.length;
      expect(rich).withContext('rich ' + rich).toBeGreaterThan(.12);
      expect(rich).withContext('rich ' + rich).toBeLessThan(.45);
      expect(clean).withContext('clean ' + clean).toBeGreaterThan(.4);
      // No clean or full stretch goes on for so long that the road feels the same again.
      let run = 0, longest = 0;
      for (const value of best) longest = Math.max(longest, run = value > .4 ? 0 : run + 5);
      expect(longest).withContext('longest clean run').toBeLessThan(900);
    });
  }

  it('piles more leaves on the outer edge of a bend', async () => {
    await loadTrack('haruna');
    const { sections } = mountainRoute('haruna', 'down'), spots = new LeafSpots(sections);
    const heaped = roadBends(sections).filter(({ from, to, side, turn }) => turn > 1.7 && spots.at(side, (from + to) / 2) > .6);
    expect(heaped.length).toBeGreaterThan(1);
    const outer = heaped.filter(({ from, to, side }) => spots.at(side, (from + to) / 2) > spots.at(-side, (from + to) / 2));
    expect(outer.length).toBe(heaped.length);
  });
});
