import { cityBoundsM, TILE_WIDTH_M, tileKind } from '../../models/world-descriptor';
import { followOrigin, HOME_TILES, type RenderOrigin } from './render-origin';

describe('render origin', () => {
  const fresh = (): RenderOrigin => ({ x: 0, z: 0 });

  it('keeps the origin at zero over the whole city box', () => {
    const { minX, maxX, minZ, maxZ } = cityBoundsM();
    const origin = fresh();
    for (const [x, z] of [[minX, minZ], [maxX, minZ], [maxX, maxZ], [minX, maxZ]]) {
      expect(followOrigin(origin, x!, z!)).toBeFalse();
      expect(origin).toEqual({ x: 0, z: 0 });
    }
  });

  it('rebases only past the trigger and keeps a hysteresis band', () => {
    const origin = fresh();
    const home = (HOME_TILES + 0.5) * TILE_WIDTH_M;
    const seen = [0, home + 100, home + 50, home - 100].map(x => { followOrigin(origin, x, 0); return origin.x; });
    expect(seen).toEqual([0, 4800, 4800, 0]);
  });

  it('snaps back to zero while any city tile can still be resident', () => {
    const origin: RenderOrigin = { x: 4800, z: 0 };
    expect(followOrigin(origin, HOME_TILES * TILE_WIDTH_M, 0)).toBeTrue();
    expect(origin).toEqual({ x: 0, z: 0 });
  });

  it('keeps the player inside the trigger distance out to 100 km', () => {
    const origin = fresh();
    for (let x = 0; x <= 100_000; x += 250) {
      followOrigin(origin, x, -x / 3);
      const limit = origin.x === 0 && origin.z === 0 ? (HOME_TILES + 0.5) * TILE_WIDTH_M : 2800;
      expect(Math.max(Math.abs(x - origin.x), Math.abs(-x / 3 - origin.z))).toBeLessThanOrEqual(limit);
    }
  });

  it('puts both dev teleport targets on open land inside their own cell', () => {
    for (const [x, origin] of [[49_920, 48_000], [96_960, 96_000]] as const) {
      const at = fresh();
      followOrigin(at, x, 0);
      expect(at.x).toBe(origin);
      expect(tileKind(Math.round(x / TILE_WIDTH_M), 0)).toBe('open');
    }
  });
});
