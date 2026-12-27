import { signal } from '@angular/core';
import type { QualityLevel } from '../../models/types';
import { AutoQuality } from './auto-quality';

describe('Automatic quality', () => {
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map();
    spyOn(Storage.prototype, 'getItem').and.callFake(key => store.get(key) ?? null);
    spyOn(Storage.prototype, 'setItem').and.callFake((key, value) => void store.set(key, value));
    spyOn(Storage.prototype, 'removeItem').and.callFake(key => void store.delete(key));
  });

  /** A machine that takes `cost` milliseconds a frame at each level. */
  function machine(cost: Record<QualityLevel, number>) {
    const state = { fps: signal(60), quality: signal('HIGH'), qualityAuto: signal(false) };
    const shown: QualityLevel[] = [];
    const auto = new AutoQuality(state, { setQuality: level => void shown.push(level) });
    auto.restore();
    return {
      auto, state, shown, cost,
      play(seconds: number, calm = true): void {
        for (let t = 0; t < seconds;) {
          const dt = Math.max(1000 / 60, cost[shown.at(-1)!]) / 1000;
          auto.track(dt, calm);
          t += dt;
        }
      },
    };
  }

  it('climbs to the best level on a strong machine and starts there next time', () => {
    const pc = machine({ low: 6, medium: 8, high: 11 });
    pc.play(60);
    expect(pc.shown).toEqual(['low', 'medium', 'high']);
    expect(machine(pc.cost).shown).toEqual(['high']);
  });

  it('goes back when a level is not smooth and never tries it again', () => {
    const pc = machine({ low: 14, medium: 25, high: 30 });
    pc.play(300);
    expect(pc.shown).toEqual(['low', 'medium', 'low']);
    const next = machine(pc.cost);
    next.play(300);
    expect(next.shown).toEqual(['low']);
  });

  it('never climbs during a chase or a timed run', () => {
    const pc = machine({ low: 6, medium: 8, high: 11 });
    pc.play(60, false);
    expect(pc.shown).toEqual(['low']);
  });

  it('drops for a heavier place, even in a timed run, and settles on the level that still fits', () => {
    const pc = machine({ low: 6, medium: 8, high: 11 });
    pc.play(60);
    Object.assign(pc.cost, { medium: 16, high: 28 });
    pc.play(20, false);
    expect(pc.shown.at(-1)).toBe('low');
    pc.play(300);
    expect(pc.shown.slice(3)).toEqual(['low', 'medium']);
  });

  it('reacts to one slow frame in five, not only to a steady crawl', () => {
    const pc = machine({ low: 6, medium: 8, high: 11 });
    pc.play(60);
    for (let i = 0; i < 400; i++) pc.auto.track(i % 5 ? 1 / 60 : 1 / 30, true);
    expect(pc.shown.at(-1)).toBe('low');
  });

  it('keeps the better picture where a lower level does not help', () => {
    const pc = machine({ low: 6, medium: 8, high: 11 });
    pc.play(60);
    Object.assign(pc.cost, { low: 39, medium: 40, high: 40 });
    pc.play(30);
    expect(pc.shown.slice(3)).toEqual(['low', 'high']);
    expect(pc.state.quality()).toBe('HIGH');
  });

  it('obeys a level chosen by hand until automatic is chosen again', () => {
    const pc = machine({ low: 6, medium: 8, high: 11 });
    pc.auto.choose('medium');
    pc.play(120);
    expect(pc.shown).toEqual(['low', 'medium']);
    const next = machine(pc.cost);
    expect(next.state.qualityAuto()).toBeFalse();
    next.auto.choose('auto');
    next.play(60);
    expect(next.shown).toEqual(['medium', 'high']);
    expect(machine(pc.cost).state.qualityAuto()).toBeTrue();
  });
});
