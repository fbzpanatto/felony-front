import * as T from 'three';
import { ForestInstances } from './forest-instances';

describe('Forest instance uploads', () => {
  function setup() {
    const mesh = new ForestInstances(new T.PlaneGeometry(), new T.MeshBasicMaterial(), 8);
    const matrix = new T.Matrix4(), tone = new T.Color();
    function draw(xs: number[], tint = .21) {
      mesh.count = xs.length;
      xs.forEach((x, i) => mesh.write(i, matrix.makeTranslation(x, 0, 0), tone.setRGB(tint, .33, .49)));
      mesh.flush();
    }
    draw([.1, .2, .3]);
    const matrices = mesh.instanceMatrix, colors = mesh.instanceColor!;
    matrices.clearUpdateRanges();
    colors.clearUpdateRanges();
    return { draw, mesh, matrices, colors };
  }

  it('reuses Float32 values across hiding, shrinking and returning at the same LOD', () => {
    const { draw, matrices, colors } = setup();
    const versions = [matrices.version, colors.version];
    draw([.1, .2]);
    draw([]);
    draw([.1, .2, .3 + Number.EPSILON]);
    expect([matrices.version, colors.version]).toEqual(versions);
    expect(matrices.updateRanges).toEqual([]);
    expect(colors.updateRanges).toEqual([]);
  });

  it('updates the reordered suffix and preserves pending writes across a skipped draw', () => {
    const { draw, matrices, colors } = setup();
    draw([.1, .3, .2]);
    expect(matrices.updateRanges).toEqual([{ start: 16, count: 32 }]);
    expect(colors.updateRanges).toEqual([]);
    draw([-.1]);
    expect(matrices.updateRanges).toEqual([{ start: 0, count: 48 }]);
    expect([12, 28, 44].map(i => matrices.array[i])).toEqual([-.1, .3, .2].map(Math.fround));
  });

  it('uploads color and transition coverage independently, including signed zero', () => {
    const { draw, mesh, matrices, colors } = setup();
    draw([.1], .4);
    expect(matrices.updateRanges).toEqual([]);
    expect(colors.updateRanges).toEqual([{ start: 0, count: 3 }]);
    colors.clearUpdateRanges();
    const m = new T.Matrix4().makeTranslation(.1, 0, 0);
    for (const value of [-0, .25, -.25]) {
      m.elements[3] = value;
      mesh.write(0, m, new T.Color(.4, .33, .49));
      mesh.flush();
      expect(matrices.updateRanges).toEqual([{ start: 0, count: 16 }]);
      expect(Object.is(matrices.array[3], value)).toBeTrue();
      expect(colors.updateRanges).toEqual([]);
      matrices.clearUpdateRanges();
    }
  });
});
