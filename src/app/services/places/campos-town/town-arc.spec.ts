import { hermite } from '../../traffic/street/lane-graph';
import { keepOffKerb } from './town-arc';

const HALF = 6.8;
/** Two streets that meet in an L at the origin: one from the south, one to the east. */
const corner = (x: number, z: number) => Math.min(
  Math.hypot(x, Math.min(0, z)), Math.hypot(Math.min(0, x), z)) - HALF;

describe('Campos junction turns', () => {
  it('bows a turn that cuts the corner back onto the pavement', () => {
    const draft = hermite('connector', 't', 0, 1, 10, 3, 24, 0, -1, 24, 3, .8, -.6);
    const cut = () => Math.max(...draft.xs.map((x, i) => corner(x, draft.zs[i])));
    expect(cut()).toBeGreaterThan(0);
    keepOffKerb(draft, corner);
    expect(cut()).toBeLessThan(-1.2);
    expect([draft.xs[0], draft.zs[0], draft.xs.at(-1), draft.zs.at(-1)]).toEqual([3, 24, 24, 3]);
    expect([draft.tx[0], draft.tz[0]]).toEqual([0, -1]);
    expect(draft.tx.at(-1)).toBeCloseTo(.8, 9);
    expect(draft.tz.at(-1)).toBeCloseTo(-.6, 9);
    expect(draft.tx.length).toBe(draft.xs.length);
  });

  it('checks the inside of a long straight leg that has no points of its own', () => {
    const draft = { kind: 'connector' as const, edgeId: 't', junction: 0, rank: 1, speedCap: 10, ring: null,
      xs: [3, 24], zs: [24, 3], tx: [0, 1], tz: [-1, 0] };
    expect(draft.xs.every((x, i) => corner(x, draft.zs[i]) < -1.2)).toBeTrue();
    keepOffKerb(draft, corner);
    expect(draft.xs.length).toBeGreaterThan(2);
    expect(Math.max(...draft.xs.map((x, i) => corner(x, draft.zs[i])))).toBeLessThan(-1.2);
  });

  it('leaves a turn with room alone', () => {
    const draft = hermite('connector', 't', 0, 1, 10, -3, 12, 0, -1, 12, 3, 1, 0), before = structuredClone(draft);
    keepOffKerb(draft, corner);
    expect(draft).toEqual(before);
  });

  it('sees an island nose between two points of a turn', () => {
    const nose = (x: number, z: number) => 1 - Math.hypot(x, z - 16);
    const draft = { ...hermite('connector', 't', 0, 1, 10, .5, 0, 0, 1, .5, 32, 0, 1), xs: [.5, .5], zs: [0, 32], tx: [0, 0], tz: [1, 1] };
    keepOffKerb(draft, nose);
    expect(Math.max(...draft.xs.map((x, i) => nose(x, draft.zs[i])))).toBeLessThan(-1.2);
  });
});
