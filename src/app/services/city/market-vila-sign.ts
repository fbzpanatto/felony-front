import { Path, Shape, ShapeGeometry, Vector2, type BufferGeometry } from 'three';
import { cached, Faces, merged, signWord, type SignWord } from './building-kit';
import type { Job } from './facade-core';

const GLYPHS: Readonly<Record<string, readonly (readonly number[])[]>> = {
  M: [[0,0, 0,10, 1.5,10, 3,5.5, 4.5,10, 6,10, 6,0, 4.5,0, 4.5,6.4, 3.5,3.5, 2.5,3.5, 1.5,6.4, 1.5,0]],
  E: [[0,0, 0,10, 5,10, 5,8.5, 1.6,8.5, 1.6,5.9, 4.4,5.9, 4.4,4.4, 1.6,4.4, 1.6,1.5, 5,1.5, 5,0]],
  R: [[0,0, 0,10, 4.2,10, 5.6,8.7, 5.6,5.9, 4.25,4.7, 5.85,0, 4.1,0, 2.65,4.6, 1.6,4.6, 1.6,0], [1.6,6.05, 3.65,6.05, 4,6.4, 4,8.1, 3.6,8.5, 1.6,8.5]],
  C: [[1.4,0, 0,1.4, 0,8.6, 1.4,10, 4.2,10, 5.5,8.65, 4.4,7.65, 3.6,8.45, 2,8.45, 1.6,8, 1.6,2, 2,1.55, 3.6,1.55, 4.4,2.35, 5.5,1.35, 4.2,0]],
  A: [[0,0, 2,10, 4,10, 6,0, 4.35,0, 3.95,2.35, 2.05,2.35, 1.65,0], [2.3,3.85, 3.7,3.85, 3,8.05]],
  D: [[0,0, 0,10, 4,10, 5.6,8.45, 5.6,1.55, 4,0], [1.6,1.55, 3.35,1.55, 4,2.15, 4,7.85, 3.35,8.45, 1.6,8.45]],
  O: [[1.5,0, 0,1.5, 0,8.5, 1.5,10, 4.1,10, 5.6,8.5, 5.6,1.5, 4.1,0], [2.1,1.55, 3.5,1.55, 4,2.05, 4,7.95, 3.5,8.45, 2.1,8.45, 1.6,7.95, 1.6,2.05]],
  V: [[0,10, 1.7,10, 3,2.35, 4.3,10, 6,10, 4,0, 2,0]],
  I: [[0,0, 0,10, 1.65,10, 1.65,0]],
  L: [[0,0, 0,10, 1.6,10, 1.6,1.55, 5,1.55, 5,0]],
  B: [[0,0, 0,10, 4.2,10, 5.5,8.7, 5.5,6.3, 4.6,5.2, 5.7,4, 5.7,1.35, 4.35,0], [1.6,6, 3.7,6, 3.95,6.4, 3.95,8.12, 3.6,8.5, 1.6,8.5], [1.6,1.5, 3.75,1.5, 4.1,1.9, 4.1,4, 3.65,4.5, 1.6,4.5]],
  F: [[0,0, 0,10, 5,10, 5,8.5, 1.6,8.5, 1.6,5.75, 4.4,5.75, 4.4,4.25, 1.6,4.25, 1.6,0]],
  G: [[1.4,0, 0,1.4, 0,8.6, 1.4,10, 4.3,10, 5.6,8.7, 4.5,7.7, 3.7,8.5, 2,8.5, 1.6,8, 1.6,2, 2,1.5, 3.65,1.5, 4,1.9, 4,4, 2.9,4, 2.9,5.45, 5.6,5.45, 5.6,1.35, 4.25,0]],
  H: [[0,0, 0,10, 1.6,10, 1.6,5.85, 4,5.85, 4,10, 5.6,10, 5.6,0, 4,0, 4,4.25, 1.6,4.25, 1.6,0]],
  N: [[0,0, 0,10, 1.6,10, 4,3.6, 4,10, 5.6,10, 5.6,0, 4,0, 1.6,6.4, 1.6,0]],
  P: [[0,0, 0,10, 4.25,10, 5.6,8.65, 5.6,5.75, 4.25,4.4, 1.6,4.4, 1.6,0], [1.6,6, 3.65,6, 4,6.4, 4,8.1, 3.65,8.45, 1.6,8.45]],
  S: [[1.25,0, 0,1.25, 1.1,2.35, 1.9,1.5, 3.65,1.5, 4,1.9, 4,3.65, 3.55,4.15, 1.3,4.75, 0,6, 0,8.65, 1.35,10, 4.3,10, 5.6,8.7, 4.5,7.65, 3.7,8.5, 1.95,8.5, 1.6,8.1, 1.6,6.55, 2.05,6.05, 4.3,5.45, 5.6,4.2, 5.6,1.35, 4.25,0]],
  T: [[0,8.45, 0,10, 5.6,10, 5.6,8.45, 3.6,8.45, 3.6,0, 2,0, 2,8.45]],
  U: [[0,10, 1.6,10, 1.6,2, 2.1,1.5, 3.5,1.5, 4,2, 4,10, 5.6,10, 5.6,1.5, 4.1,0, 1.5,0, 0,1.5]],
  Z: [[0,0, 0,1.4, 3.75,8.5, 0.15,8.5, 0.15,10, 5.6,10, 5.6,8.6, 1.85,1.5, 5.6,1.5, 5.6,0]],
};

export function marketVilaSign() {
  return outlinedSign('MERCADO VILA');
}

const approvedSigns = {
  PADARIA: ['PÃO DA LUZ', 'centralCornice', 'centralWalnut'],
  CAFE: ['CAFÉ', 'centralOlive', 'shopCream'],
  MERCADO: ['MERCADO VILA', 'laBandOlive', 'shopCream'],
  LIVROS: ['LIVROS DO BAIRRO', 'centralBlue', 'shopCream'],
} as const satisfies Partial<Record<SignWord, readonly [string, string, string]>>;

export function approvedRetailSign(job: Job, word: SignWord) {
  return !job.reservationGeometry && job.storefrontPilot !== 'legacy' && word in approvedSigns ? approvedSigns[word as keyof typeof approvedSigns] : undefined;
}

export function retailSign(job: Job, word: number, ornaments = true) {
  const name = signWord(word);
  const approved = approvedRetailSign(job, name);
  if (approved) return outlinedSign(approved[0], ornaments);
  return job.style.key === 'latin' && job.storefrontPilot !== 'legacy' ? outlinedSign(name, ornaments) : job.style.sign(word, false);
}

export function outlinedSign(word: SignWord | 'BIBLIOTECA' | 'RODOVIÁRIA' | 'POLÍCIA' | 'MERCADO VILA' | 'PAO DA LUZ' | 'PÃO DA LUZ' | 'P' | 'LIVROS DO BAIRRO' | 'CAFÉ' | 'LIVRARIA' | 'EDIFÍCIO CENTRAL' | 'EDIFÍCIO MIRANTE' | 'HOTEL VILA' | 'GALERIA VILA', ornaments = true) {
  return cached(`retail-outline-${word}-${ornaments}`, () => {
    let x = 0;
    const letters = Array.from(word).flatMap(letter => {
      if (letter === ' ') {
        x += 3.6;
        return [];
      }
      const [base, accent] = letter.normalize('NFD');
      const [outline, ...holes] = GLYPHS[base];
      const points = (contour: readonly number[]) => contour.flatMap((coord, i) =>
        i % 2 === 0 ? [new Vector2(coord, contour[i + 1])] : []);
      const shape = new Shape(points(outline));
      shape.holes = holes.map(hole => new Path(points(hole)));
      const geometry = new ShapeGeometry(shape);
      geometry.translate(x, -5, 0);
      const width = Math.max(...outline.filter((_, i) => i % 2 === 0));
      const start = x;
      x += width + 1.5;
      if (!accent) return [geometry];
      const tilde = accent === '\u0303';
      const mark = tilde
        ? [0,10.6, 0.7,11.8, 1.7,11.95, 2.8,11.35, 3.4,11.9, 4,11.45, 3.3,10.55, 2.4,10.45, 1.3,10.95, 0.65,10.35]
        : [0,10.55, 1.1,10.55, 2.1,12, 0.7,12];
      return [geometry, new ShapeGeometry(new Shape(points(mark))).translate(start + width / 2 - (tilde ? 2 : 0.75), -5, 0)];
    });
    const span = ornaments ? x + 23 : x - 1.5;
    const parts: BufferGeometry[] = letters.map(g => g.translate(-(x - 1.5) / 2, 0, 0));
    if (ornaments) {
      const bars = new Faces();
      for (const left of [-span / 2, span / 2 - 7.5]) for (const y of [-2.35, 1.55]) {
        bars.poly([[left, y, 0], [left + 7.5, y, 0], [left + 7.5, y + 0.8, 0], [left, y + 0.8, 0]]);
      }
      parts.push(bars.build());
    }
    return merged(parts).scale(1 / span, 0.1, 1);
  });
}
