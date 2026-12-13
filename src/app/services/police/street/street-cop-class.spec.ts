import { COP_CLASS_MIX } from '../../../models/police-constants';
import type { CopClassId } from '../../../models/police-constants';
import { buildCopClasses, pickCopClass } from './street-cop-class';

describe('street cop classes', () => {
  const classes = buildCopClasses();
  const ROLLS = 1000;

  function share(id: CopClassId, top: number, heat: number): number {
    let hits = 0;
    for (let i = 0; i < ROLLS; i++) if (pickCopClass(classes, i / ROLLS, top, heat).id === id) hits++;
    return hits / ROLLS;
  }

  it('orders the chase cap bands heavy below the player, medium just above, fast highest', () => {
    expect(classes.heavy.capMax).toBeLessThan(1);
    expect(classes.medium.capMin).toBeGreaterThan(1);
    expect(classes.fast.capMin).toBeGreaterThanOrEqual(classes.medium.capMax);
    expect(classes.fast.patrolSpec.maxSpeed).toBeGreaterThan(classes.medium.patrolSpec.maxSpeed);
  });

  it('keeps mass and hp ordered and the fast car light enough to be pitted by the interceptor rule', () => {
    expect(classes.heavy.patrolSpec.mass).toBeGreaterThan(classes.medium.patrolSpec.mass);
    expect(classes.fast.patrolSpec.mass).toBeLessThan(classes.medium.patrolSpec.mass);
    expect(classes.fast.patrolSpec.mass).toBeGreaterThanOrEqual(0.95);
    expect(classes.heavy.patrolSpec.hp).toBeGreaterThan(classes.medium.patrolSpec.hp);
    expect(classes.fast.patrolSpec.hp).toBeLessThan(classes.medium.patrolSpec.hp);
    expect(classes.heavy.pit).toBeFalse();
    expect(classes.heavy.boxPull).toBeGreaterThan(classes.medium.boxPull);
  });

  it('builds pursuit specs that steer harder than the patrol spec', () => {
    for (const cls of Object.values(classes)) {
      expect(cls.pursuitSpec.steerRate).toBeGreaterThan(cls.patrolSpec.steerRate);
      expect(cls.pursuitSpec.maxSpeed).toBe(cls.patrolSpec.maxSpeed);
    }
  });

  it('rolls medium first so a zero roll is always the interceptor', () => {
    for (const heat of [1, 3, 5]) expect(pickCopClass(classes, 0, COP_CLASS_MIX.fastTop, heat).id).toBe('medium');
  });

  it('sends more fast cars after a fast player and fewer heavy ones', () => {
    const { slowTop, fastTop } = COP_CLASS_MIX;
    expect(share('fast', fastTop, 3)).toBeGreaterThan(share('fast', slowTop, 3) + 0.15);
    expect(share('heavy', fastTop, 3)).toBeLessThan(share('heavy', slowTop, 3));
    expect(share('fast', slowTop, 1)).toBeLessThan(0.12);
  });

  it('raises heavy and fast shares with heat', () => {
    const top = (COP_CLASS_MIX.slowTop + COP_CLASS_MIX.fastTop) / 2;
    expect(share('heavy', top, 5)).toBeGreaterThan(share('heavy', top, 1));
    expect(share('fast', top, 5)).toBeGreaterThan(share('fast', top, 1));
    expect(share('medium', top, 5)).toBeLessThan(share('medium', top, 1));
  });

  it('falls back to the slow-player mix on foot', () => {
    expect(share('fast', 0, 3)).toBe(share('fast', COP_CLASS_MIX.slowTop, 3));
  });
});
