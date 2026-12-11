import * as THREE from 'three';
import { hash2 } from '../../../models/utils';
import { cached, merged } from './geometry';

const GLYPHS = 7;

export function blockGlyphRow(variant: number, vertical: boolean): THREE.BufferGeometry {
  return cached(`block-glyph-${variant}-${vertical}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) / 6;
      parts.push(new THREE.RingGeometry(0.018, 0.028, 8).scale(1, 7, 1).translate(x - 0.025, 0.1, 0));
      parts.push(new THREE.PlaneGeometry(0.008, 0.5).translate(x + 0.035, 0.05, 0));
      parts.push(new THREE.PlaneGeometry(0.05, 0.04).translate(x + 0.04, hash2(variant, i) > 0.5 ? 0.1 : -0.1, 0));
      parts.push(new THREE.PlaneGeometry(0.075, 0.04).translate(x, -0.3, 0));
    }
    const geo = merged(parts);
    return vertical ? geo.rotateZ(Math.PI / 2) : geo;
  });
}

export function glyphRow(variant: number, vertical: boolean): THREE.BufferGeometry {
  return cached(`glyph${variant}${vertical ? 'v' : 'h'}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    const cell = 1 / GLYPHS;
    for (let g = 0; g < GLYPHS; g++) {
      for (let s = 0; s < 3; s++) {
        const a = hash2(variant * 11 + g * 3 + 1, s * 7 + 2);
        const b = hash2(variant * 5 + g * 13 + 4, s * 3 + 9);
        const flat = a > 0.5;
        const major = 0.3 + 0.5 * b;
        const across = 0.3;
        const along = (flat ? major : across) * cell * 0.8;
        const high = flat ? across : major;
        const offA = (a - 0.5) * 0.5 * cell;
        const offB = (b - 0.5) * 0.55;
        const c = -0.5 + (g + 0.5) * cell + offA;
        parts.push(vertical
          ? new THREE.PlaneGeometry(high * 0.8, along).translate(offB * 0.6, -c, 0)
          : new THREE.PlaneGeometry(along, high * 0.8).translate(c, offB * 0.6, 0));
      }
    }
    return merged(parts);
  });
}

const FONT: Readonly<Record<string, readonly string[]>> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10101', '10011', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
};

const SIGN_WORDS = ['CAFE', 'MERCADO', 'PADARIA', 'FARMA', 'LANCHES', 'BANCO', 'HOTEL', 'PIZZA', 'LIVROS', 'FLORES', 'BAR', 'OFICINA', 'PORTO', 'HOSPITAL', 'POLICIA', 'TEATRO', 'ESCOLA', 'CINEMA', 'TERMINAL', 'ESTADIO', 'POSTO', 'LANCHONETE'] as const;

/** The district's own name, for the football ground board. */
export const PORTO_SIGN = SIGN_WORDS.indexOf('PORTO');

export const SIGN_VARIANTS = SIGN_WORDS.length;
export type SignWord = typeof SIGN_WORDS[number];

export function signIndex(word: SignWord): number {
  return SIGN_WORDS.indexOf(word);
}

export function signWord(variant: number): SignWord {
  return SIGN_WORDS[variant % SIGN_WORDS.length];
}

export function letterRow(variant: number, vertical: boolean): THREE.BufferGeometry {
  return letterText(signWord(variant), vertical);
}

export function letterText(word: string, vertical = false): THREE.BufferGeometry {
  return cached(`letters-${word}-${vertical}`, () => {
    const pitch = 1 / Math.max(word.length, 5);
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < word.length; i++) {
      const rows = FONT[word[i]];
      if (!rows) continue;
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 5; c++) {
          if (rows[r][c] !== '1') continue;
          let run = 1;
          while (c + run < 5 && rows[r][c + run] === '1') run++;
          const mid = (c + run / 2) / 5 - 0.5;
          const cy = 0.5 - (r + 0.5) / 7;
          if (vertical) {
            const top = (word.length * pitch) / 2 - (i + 0.5) * pitch;
            parts.push(new THREE.PlaneGeometry((run / 5) * 0.5, (pitch * 0.86) / 7).translate(mid * 0.5, top + cy * pitch * 0.86, 0));
          } else {
            const left = -(word.length * pitch) / 2 + (i + 0.5) * pitch;
            parts.push(new THREE.PlaneGeometry((run / 5) * pitch * 0.8, 0.86 / 7).translate(left + mid * pitch * 0.8, cy * 0.86, 0));
          }
          c += run - 1;
        }
      }
    }
    return merged(parts);
  });
}
