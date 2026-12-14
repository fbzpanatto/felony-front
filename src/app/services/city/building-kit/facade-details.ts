import { withDistanceModel } from '../building-lod';
import * as THREE from 'three';
import { FLOOR_H, Faces, type Vec, cached, block, merged } from './geometry';

const RIBS = 6;

const STRIPES = 8;

const AWNING_TILT = 0.42;

export const BALCONY_DEPTH = 1.1;

export function balconyPanel(cols: number, rows: number, continuous: boolean): THREE.BufferGeometry {
  return cached(`balcony-${cols}x${rows}-${continuous ? 1 : 0}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    const slab = 0.14 / (FLOOR_H * rows);
    for (let r = 1; r <= rows; r++) {
      const y = (r - 1) / rows + (r === 1 ? slab / 2 : 0);
      if (continuous) {
        parts.push(block(0, y, BALCONY_DEPTH / 2, 1, slab, BALCONY_DEPTH));
      } else {
        for (let c = 0; c < cols; c++) {
          if ((c + r) % 2 === 1 && cols > 2) continue;
          const u = -0.5 + (c + 0.5) / cols;
          const w = 0.7 / cols;
          parts.push(block(u, y, 0.45, w, slab, 0.9));
        }
      }
    }
    return merged(parts);
  });
}

export function deckPanel(cols: number, rows: number): THREE.BufferGeometry {
  return cached(`deck-${cols}x${rows}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let r = 0; r < rows; r++) {
      const y = r / rows;
      parts.push(block(0, y + 0.12 / rows, 0, 1, 0.24 / rows, 1));
      parts.push(block(0, y + 0.36 / rows, 0.47, 1, 0.3 / rows, 0.06));
      parts.push(block(0, y + 0.36 / rows, -0.47, 1, 0.3 / rows, 0.06));
      parts.push(block(0.47, y + 0.36 / rows, 0, 0.06, 0.3 / rows, 1));
      parts.push(block(-0.47, y + 0.36 / rows, 0, 0.06, 0.3 / rows, 1));
    }
    for (let c = 0; c <= cols; c++) {
      const u = -0.48 + (c * 0.96) / cols;
      for (const z of [-0.47, 0.47]) parts.push(block(u, 0.5, z, 0.05, 1, 0.05));
    }
    parts.push(block(0, 1, 0, 1, 0.03, 1));
    return merged(parts);
  });
}

export function shutterGeo(): THREE.BufferGeometry {
  const full = cached('shutter', () => {
    const parts: THREE.BufferGeometry[] = [block(0, 0.5, -0.05, 1, 1, 0.06)];
    for (let i = 0; i < RIBS; i++) {
      const rib = block(0, (i + 0.5) / RIBS, 0, 1, 0.5 / RIBS, 0.05);
      // The backing plate hides the last BoxGeometry face (-Z).
      rib.setIndex(Array.from(rib.getIndex()!.array).slice(0, -6));
      parts.push(rib);
    }
    parts.push(block(0, 1, 0.02, 1.02, 0.1, 0.16));
    return merged(parts);
  });
  return withDistanceModel(full, () => merged([
    block(0, 0.5, -0.05, 1, 1, 0.06), block(0, 1, 0.02, 1.02, 0.1, 0.16),
  ]));
}

const LATTICE_PITCH = 0.2;

export function latticeGeo(width: number, pitch = LATTICE_PITCH): THREE.BufferGeometry {
  const slats = Math.max(2, Math.round(width / pitch));
  const full = cached(`lattice-${slats}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < slats; i++) parts.push(block(-0.5 + (i + 0.5) / slats, 0.5, 0, 0.5 / slats, 1, 0.05));
    parts.push(block(0, 0.02, 0, 1, 0.04, 0.07), block(0, 0.98, 0, 1, 0.04, 0.07));
    return merged(parts);
  });
  return withDistanceModel(full, () => {
    const count = Math.max(2, Math.ceil(slats / 2));
    const parts = [block(0, 0.02, 0, 1, 0.04, 0.07), block(0, 0.98, 0, 1, 0.04, 0.07)];
    for (let i = 0; i < count; i++) parts.push(block(-0.5 + (i + 0.5) / count, 0.5, 0, 0.5 / count, 1, 0.05));
    return merged(parts);
  });
}

export const AWNING_DROP = Math.sin(AWNING_TILT) + 0.19;

export function storefrontAwningGeo(): THREE.BufferGeometry {
  return cached('storefront-awning', () => merged([
    block(0, 0, 0.5, 1, 0.05, 1).rotateX(AWNING_TILT),
    block(0, -Math.sin(AWNING_TILT) - 0.09, Math.cos(AWNING_TILT), 1, 0.2, 0.045),
  ]));
}

export function awningGeo(odd: boolean): THREE.BufferGeometry {
  return cached(`awning${odd ? 1 : 0}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    const w = 1 / STRIPES;
    for (let i = odd ? 1 : 0; i < STRIPES; i += 2) {
      const u = -0.5 + (i + 0.5) * w;
      parts.push(block(u, 0, 0.5, w, 0.05, 1).rotateX(AWNING_TILT));
      parts.push(block(u, -Math.sin(AWNING_TILT) - 0.09, Math.cos(AWNING_TILT), w, 0.2, 0.03));
    }
    return merged(parts);
  });
}

export type Rect4 = readonly [number, number, number, number];

const OUTER: Rect4 = [-0.5, 0.5, -0.5, 0.5];

function perimeter([x0, x1, z0, z1]: Rect4, y: number): Vec[] {
  return [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]];
}

function connect(f: Faces, from: Vec[], to: Vec[]): void {
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4;
    const a = from[i], b = from[next], c = to[next], d = to[i];
    const axis = i % 2 === 0 ? 2 : 0;
    if (a[1] === d[1] && a[axis] === d[axis]) continue;
    f.poly([a, b, c, d], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
}

function rim(inner: Rect4, lower: Rect4 = OUTER, split = 0): THREE.BufferGeometry {
  const f = new Faces();
  const base = perimeter(lower, 0), top = perimeter(OUTER, 1);
  const insideBase = perimeter(inner, 0), insideTop = perimeter(inner, 1);
  connect(f, insideBase, base);
  connect(f, insideTop, insideBase);
  connect(f, top, insideTop);
  if (split > 0) {
    const step = perimeter(lower, split), lip = perimeter(OUTER, split);
    connect(f, base, step);
    connect(f, step, lip);
    connect(f, lip, top);
  } else {
    connect(f, base, top);
  }
  return f.build();
}

export function ringGeo(fx: number, fz: number): THREE.BufferGeometry {
  return cached(`ring-${fx}-${fz}`, () => rim([fx - 0.5, 0.5 - fx, fz - 0.5, 0.5 - fz]));
}

/** Cap ring over a stepped bed mould, in a unit box; `lower` and `inner` are fractions of that box. */
export function copingGeo(lower: Rect4, inner: Rect4, split: number): THREE.BufferGeometry {
  return cached(`coping-${lower.join()}-${inner.join()}-${split}`, () => rim(inner, lower, split));
}

export function mullionGeo(n: number, skylight = false): THREE.BufferGeometry {
  return cached(`mullion-${n}-${skylight}`, () => {
    const bar = 0.08 / (n * 1.5);
    if (skylight) {
      const f = new Faces();
      const strip = (l: number, r: number, y: number, top: number): void => {
        f.poly([[l, y, 0.04], [r, y, 0.04], [r, top, 0.04], [l, top, 0.04]]);
        f.poly([[l, y, -0.04], [l, y, 0.04], [l, top, 0.04], [l, top, -0.04]]);
        f.poly([[r, y, 0.04], [r, y, -0.04], [r, top, -0.04], [r, top, 0.04]]);
      };
      const edge = 0.5 + bar / 2;
      strip(-edge, edge, 0.97, 1);
      f.poly([[-edge, 1, 0.04], [edge, 1, 0.04], [edge, 1, -0.04], [-edge, 1, -0.04]]);
      for (let i = 0; i <= n; i++) {
        const x = i / n - 0.5;
        strip(x - bar / 2, x + bar / 2, 0, 0.97);
      }
      return f.build();
    }
    const parts: THREE.BufferGeometry[] = [block(0, 0.985, 0, 1, 0.03, 0.08)];
    for (let i = 0; i <= n; i++) parts.push(block(-0.5 + i / n, 0.5, 0, bar, 1, 0.08));
    return merged(parts);
  });
}

export type InteriorKind = 'goods' | 'books' | 'tables' | 'counter' | 'plants' | 'lobby';

/**
 * What a shop window shows (the pilot paints shelves of goods): furniture and its items as two
 * pieces, so each takes its own colour. Unit space, front and top faces only (triangle budget).
 */
export function interiorGeo(kind: InteriorKind, n: number, variant: number): readonly [THREE.BufferGeometry, THREE.BufferGeometry] {
  const id = `interior-${kind}-${n}-${variant}`;
  const build = (items: boolean): THREE.BufferGeometry => {
    const frame: THREE.BufferGeometry[] = [];
    const goods: THREE.BufferGeometry[] = [];
    const box = (list: THREE.BufferGeometry[], x: number, y: number, w: number, h: number, d: number = 0.8): void => {
      list.push(new THREE.PlaneGeometry(w, h).translate(x, y + h / 2, d / 2), new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, y + h, 0));
    };
    const step = (i: number, row: number): number => (i * 7 + row * 3 + variant * 5) % 4;
    const shelf = (y: number, count: number, row: number, base: number, rise: number, fill: number): void => {
      box(frame, 0, y - 0.02, 1, 0.02, 1);
      for (let i = 0; i < count; i++) box(goods, -0.5 + (i + 0.5) / count, y, fill / count, base + rise * step(i, row));
    };
    const tables = (count: number, y: number): void => {
      for (let i = 0; i < count; i++) {
        const x = -0.5 + (i + 0.5) / count + (variant - 1) * 0.03;
        box(frame, x, y, 0.13, 0.02);
        box(frame, x, 0, 0.015, y);
        for (const side of [-1, 1]) {
          box(frame, x + side * 0.1, 0, 0.04, y * 0.6);
          box(frame, x + side * 0.12, 0, 0.008, y * 1.1);
        }
      }
    };
    const slots = Math.min(6, n * 2);
    if (kind === 'goods') [0.4, 0.7].forEach((y, row) => shelf(y, slots, row, 0.05, 0.025, 0.55));
    if (kind === 'books') [0.3, 0.52, 0.74].forEach((y, row) => shelf(y, Math.min(10, n * 4), row, 0.1, 0.012, 0.7));
    if (kind === 'tables') {
      tables(Math.min(4, n), 0.27);
      shelf(0.72, slots, 1, 0.06, 0.02, 0.4);
    }
    if (kind === 'counter') {
      box(frame, variant === 2 ? 0.1 : 0, 0, 0.7, 0.36);
      shelf(0.66, slots, 0, 0.05, 0.02, 0.6);
    }
    if (kind === 'plants') {
      [0.12, 0.26, 0.4].forEach((y, row) => {
        box(frame, 0, 0, 0.9 - row * 0.2, y);
        for (let i = 0; i < slots; i++) box(goods, (-0.5 + (i + 0.5) / slots) * (0.85 - row * 0.2), y, 0.08, 0.08 + 0.03 * step(i, row));
      });
    }
    if (kind === 'lobby') {
      box(frame, (variant - 1) * 0.2, 0, 0.3, 0.36);
      box(goods, variant === 1 ? 0.32 : -0.4 + variant * 0.4, 0, 0.08, 0.3);
    }
    return merged(items ? goods : frame);
  };
  return [cached(`${id}-frame`, () => build(false)), cached(`${id}-items`, () => build(true))];
}

export function pilasterPanel(n: number, width: number): THREE.BufferGeometry {
  return cached(`pilaster-${n}-${width}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) parts.push(block(-0.5 + (i + 0.5) / n, 0.5, 0.11, width / n, 1, 0.22));
    return merged(parts);
  });
}

export function finPanel(n: number, width: number): THREE.BufferGeometry | null {
  if (n < 2) return null;
  return cached(`fin-${n}-${width}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 1; i < n; i++) parts.push(block(-0.5 + i / n, 0.5, 0.11, width / n, 1, 0.22));
    return merged(parts);
  });
}
