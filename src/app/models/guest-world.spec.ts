import { chunkRecipeSeed, defaultGuestRecipeSettings, guestWorldForStart } from './guest-world';
import { isDestroyed, markDestroyed, selectBreakableRun } from '../services/city/breakables';

const PILOT = '?organicPilot=1';
const SEED = '00112233445566778899aabbccddeeff';

describe('development guest world', () => {
  afterEach(() => selectBreakableRun(false));

  it('requires an eligible guest and opt-in before parsing the benchmark seed', () => {
    expect(guestWorldForStart(false, PILOT + '&worldSeed=broken', 1)).toBeNull();
    expect(guestWorldForStart(true, '?worldSeed=broken', 1)).toBeNull();
    expect(() => guestWorldForStart(true, PILOT + '&worldSeed=broken', 1)).toThrowError();
    expect(defaultGuestRecipeSettings({ getItem: () => null })).toBeTrue();
    expect(defaultGuestRecipeSettings({ getItem: key => key === 'massing' ? '0' : null })).toBeFalse();
    expect(defaultGuestRecipeSettings({ getItem: key => key === 'heartDebug' ? 'pocket' : null })).toBeFalse();
  });

  it('matches the canonical signed little-endian coordinate vectors', () => {
    const world = guestWorldForStart(true, PILOT + '&worldSeed=' + SEED, 1)!;
    expect(chunkRecipeSeed(world, 0, 0)).toBe(1051367116);
    expect(chunkRecipeSeed(world, -2, 3)).toBe(2176256858);
    expect(chunkRecipeSeed(world, 8, 7)).toBe(57892531);
    expect(chunkRecipeSeed(world, -2147483648, 2147483647)).toBe(2915159656);
    expect(() => chunkRecipeSeed(world, 2147483648, 0)).toThrowError(RangeError);
    expect(chunkRecipeSeed(null, -2, 3)).toBe((-2 * 73856093) ^ (3 * 19349663));
  });

  it('creates distinct run IDs and fresh seeds unless an explicit benchmark seed is supplied', () => {
    const first = guestWorldForStart(true, PILOT, 1)!;
    const next = guestWorldForStart(true, PILOT, 2)!;
    expect(first.descriptor.worldSeed).toMatch(/^[0-9a-f]{32}$/);
    expect(first.descriptor.worldSeed).not.toBe(next.descriptor.worldSeed);
    expect(first.runId).not.toBe(next.runId);
    expect(next.epoch).toBe(2);

    const replay = PILOT + '&worldSeed=' + SEED;
    const a = guestWorldForStart(true, replay, 3)!;
    const b = guestWorldForStart(true, replay, 4)!;
    expect(a.descriptor).toEqual(b.descriptor);
    expect(a.runId).not.toBe(b.runId);
    expect(Object.isFrozen(a.descriptor)).toBeTrue();
    const cells = [[-2, 3], [0, 0], [8, 7]];
    expect(cells.map(([x, z]) => chunkRecipeSeed(a, x, z)))
      .toEqual(cells.reverse().map(([x, z]) => chunkRecipeSeed(b, x, z)).reverse());
  });

  it('isolates the guest run destruction set from both legacy and a subsequent guest run', () => {
    const legacy = [123456, -9876] as const;
    const guest = [-123456, 9876] as const;
    selectBreakableRun(false);
    markDestroyed(...legacy);
    selectBreakableRun(true);
    markDestroyed(...guest);
    expect(isDestroyed(...legacy)).toBeFalse();
    expect(isDestroyed(...guest)).toBeTrue();
    selectBreakableRun(true);
    expect(isDestroyed(...guest)).toBeFalse();
    selectBreakableRun(false);
    expect(isDestroyed(...legacy)).toBeTrue();
    expect(isDestroyed(...guest)).toBeFalse();
  });
});
