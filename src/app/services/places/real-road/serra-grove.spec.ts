import * as T from 'three';
import { SerraGrove } from './serra-grove';

function pine(close: boolean) {
  const grove = new SerraGrove();
  grove.araucaria(-1924, -443, 8219, 16.85, 345, close);
  return grove.geometry()!;
}

describe('SP-123 Anime branches', () => {
  for (const close of [true, false]) {
    it('keeps the same crown on remount and joins the wood rings without degenerate faces, close=' + close, () => {
      const tree = pine(close);
      const copy = pine(close);
      const pos = tree.getAttribute('position');
      const brush = tree.getAttribute('brush');
      const indices = tree.getIndex()!;
      expect(pos.array).toEqual(copy.getAttribute('position').array);
      expect(brush.array).toEqual(copy.getAttribute('brush').array);
      const triangle = new T.Triangle();
      let smallest = Infinity;
      let wood = 0;
      for (let i = 0; i < indices.count; i += 3) {
        const a = indices.getX(i);
        if (brush.getZ(a) >= 0) continue;
        triangle.a.fromBufferAttribute(pos, a);
        triangle.b.fromBufferAttribute(pos, indices.getX(i + 1));
        triangle.c.fromBufferAttribute(pos, indices.getX(i + 2));
        smallest = Math.min(smallest, triangle.getArea());
        wood++;
      }
      expect(wood).toBeGreaterThan(0);
      expect(smallest).toBeGreaterThan(0);
      expect(indices.count / 3).toBeLessThan(close ? 1700 : 350);
      tree.dispose();
      copy.dispose();
    });
  }
});
