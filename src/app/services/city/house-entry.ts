import { Faces, cached, type Placer } from './building-kit';
import type { StyleKey } from './styles/style';

export const ENTRY_RISE = 0.12;

export function houseEntry(p: Placer, u: number, y: number, v: number, holeW: number, holeH: number, wall: string, trim: string, style?: StyleKey, porch = false): void {
  const timber = style === 'japanese' || style === 'chinese' || style === 'korean' || style === 'german';
  const arched = style === 'latin' || style === 'portuguese' || style === 'european' || style === 'french' || style === 'indian';
  const opening = Math.min(1.42 / holeW, 0.8);
  const depth = 0.265;
  const sill = ENTRY_RISE;
  const outline = arched ? [[-0.5, 2.05], [-0.33, 2.28], [0, 2.36], [0.33, 2.28], [0.5, 2.05]]
    : [[-0.5, 2.24], [0.5, 2.24]];
  const surround = cached(`house-entry-wall-${arched}-${opening}-${holeH}`, () => {
    const f = new Faces();
    const a = opening / 2;
    f.poly([[-0.5, 0, 0], [-a, 0, 0], [-a, holeH, 0], [-0.5, holeH, 0]]);
    f.poly([[a, 0, 0], [0.5, 0, 0], [0.5, holeH, 0], [a, holeH, 0]]);
    for (let i = 1; i < outline.length; i++) {
      const [l, lo] = outline[i - 1], [r, hi] = outline[i];
      f.poly([[l * opening, lo, 0], [r * opening, hi, 0], [r * opening, holeH, 0], [l * opening, holeH, 0]]);
    }
    return f.build();
  });
  const frame = cached(`house-entry-frame-${arched}-${timber}-${porch}`, () => {
    const f = new Faces(), lip = 0.035, rim = timber ? 1.22 : 1.16;
    const head = outline[0][1];
    f.poly([[-0.5, 0, 0], [-0.5, 0, -depth], [-0.5, head, -depth], [-0.5, head, 0]]);
    f.poly([[0.5, 0, -depth], [0.5, 0, 0], [0.5, head, 0], [0.5, head, -depth]]);
    f.poly([[-rim / 2, 0, lip], [-0.5, 0, lip], [-0.5, head, lip], [-rim / 2, head + 0.11, lip]]);
    f.poly([[0.5, 0, lip], [rim / 2, 0, lip], [rim / 2, head + 0.11, lip], [0.5, head, lip]]);
    for (let i = 1; i < outline.length; i++) {
      const [l, lo] = outline[i - 1], [r, hi] = outline[i];
      f.poly([[l, lo, 0], [l, lo, -depth], [r, hi, -depth], [r, hi, 0]]);
      const outer = timber ? 0.2 : 0.11;
      f.poly([[l, lo, lip], [r, hi, lip], [r * rim, hi + outer, lip], [l * rim, lo + outer, lip]]);
    }
    const edge = porch ? 0 : lip;
    f.poly([[-0.5, sill, edge], [0.5, sill, edge], [0.5, sill, -depth], [-0.5, sill, -depth]]);
    if (!porch) f.poly([[-0.5, 0, lip], [0.5, 0, lip], [0.5, sill, lip], [-0.5, sill, lip]]);
    return f.build();
  });
  const leaf = cached(`house-entry-leaf-${arched}-${timber}`, () => {
    const f = new Faces();
    for (let i = 1; i < outline.length; i++) {
      const [l, lo] = outline[i - 1], [r, hi] = outline[i];
      f.poly([[l, sill, 0], [r, sill, 0], [r, hi, 0], [l, lo, 0]]);
    }
    const slats = timber ? [-0.32, -0.16, 0, 0.16, 0.32] : [-0.23, 0.23];
    for (const x of slats) {
      f.poly([[x - 0.025, 0.28, 0.027], [x + 0.025, 0.28, 0.027], [x + 0.025, 1.89, 0.027], [x - 0.025, 1.89, 0.027]]);
    }
    return f.build();
  });
  const frameKey = style === 'chinese' ? 'cnTimberRed' : timber ? 'houseTrimWood' : trim;
  p.piece(wall, surround, u, y, v, holeW, 1, 1, 0, 1);
  p.piece(frameKey, frame, u, y, v, holeW * opening, 1, 1, 0, 1);
  p.piece('houseDoor', leaf, u, y, v - depth + 0.016, holeW * opening, 1, 1, 0, 1);
}
