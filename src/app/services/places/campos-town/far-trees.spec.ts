import * as T from 'three';
import { decodeFarTrees, encodeFarTrees } from './far-trees';
import type { Tree } from './forest-planting';

describe('Campos far trees', () => {
  it('round-trips the baked tree records', () => {
    const tree: Tree = {
      base: new T.Vector3(-1234.5, 1621.25, 873.75), species: 1, model: 1, height: 17.43, girth: 1.12,
      yaw: -0.8, tone: new T.Color().setRGB(1.31, 0.92, 0.77), distance: 0, close: false, low: false,
    };
    const [back] = decodeFarTrees(encodeFarTrees([tree]));
    expect(back.x).toBeCloseTo(-1234.5, 3);
    expect(back.y).toBeCloseTo(1621.25, 3);
    expect(back.z).toBeCloseTo(873.75, 3);
    expect(back.height).toBeCloseTo(17.43, 2);
    expect(back.girth).toBeCloseTo(1.12, 1);
    expect(Math.cos(back.yaw)).toBeCloseTo(Math.cos(-0.8), 1);
    expect(Math.sin(back.yaw)).toBeCloseTo(Math.sin(-0.8), 1);
    expect(back.model).toBe(1);
    expect(back.r).toBeCloseTo(1.31, 1);
    expect(back.b).toBeCloseTo(0.77, 1);
  });

  it('rejects a truncated file', () => {
    expect(() => decodeFarTrees(new ArrayBuffer(21))).toThrow();
  });
});
