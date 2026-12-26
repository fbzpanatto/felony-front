import { links, reachOf, type Mouth } from './tunnel-mouths';

describe('São Paulo tunnel mouths', () => {
  /** A mouth 10 m wide whose tunnel runs north, turned a little by `tilt`. */
  function mouth(x: number, z: number, tilt = 0, kerbs: Mouth['kerbs'] = []): Mouth {
    return { x, y: 0, z, tx: Math.sin(tilt), tz: -Math.cos(tilt), front: [], behind: [], half: 5, kerbs };
  }
  const all = (...mouths: Mouth[]) => new Map(mouths.map((m, k) => [k, m]));

  it('spans the road between its two kerbs', () => {
    const m = mouth(0, 0, 0, [{ at: 6, land: 1 }, { at: -7, land: -1 }]);
    const { from, to, closed } = reachOf(m, all(m));
    expect([from, to]).toEqual([-7, 6]);
    expect(closed).toEqual([true, true]);
    expect([...links(m, all(m))]).toEqual([]);
  });

  it('ends where the wall of the next bore crosses it', () => {
    const m = mouth(0, 0, .4), n = mouth(-8, 0, -.4), mouths = all(m, n);
    const at = (o: Mouth, r: number) => [o.x + o.tz * r, o.z - o.tx * r];
    const a = reachOf(m, mouths), b = reachOf(n, mouths);
    expect(a.closed).toContain(true);
    expect(b.closed).toContain(true);
    const [x, z] = at(m, a.closed[1] ? a.to : a.from), [u, w] = at(n, b.closed[1] ? b.to : b.from);
    expect(Math.hypot(x - u, z - w)).toBeLessThan(.01);
  });

  it('joins a bore that opens further on with a wall', () => {
    const m = mouth(0, 0), n = mouth(10, 9), mouths = all(m, n), found = [...links(m, mouths)];
    expect(found.some(l => Math.abs(l.length - 9) < .01)).toBeTrue();
  });
});
