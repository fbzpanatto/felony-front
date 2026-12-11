import * as THREE from 'three';
import { Pt, Pt3 } from '../types';

export interface Chart {
  a: number;
  b: number;
  axis: number;
}

export interface Slot {
  chart: Chart;
  quads: readonly (readonly Pt[])[];
  map: (a: number, b: number) => Pt3;
  outward: number;
  below: number;
  above: number;
}

interface Corner {
  a: number;
  b: number;
  w0: number;
  w1: number;
  w2: number;
}

const CHARTS: readonly Chart[] = [
  { a: 2, b: 0, axis: 1 },
  { a: 2, b: 1, axis: 0 },
  { a: 1, b: 0, axis: 2 },
];
const CHART_EPS = 1e-5;
const MIN_AREA = 1e-9;

/** Descobre em que plano o mapa da divisa projeta: topo (z, x), lado (z, y) ou face (y, x). */
export function chartOf(path: readonly Pt[], map: (a: number, b: number) => Pt3): Chart | null {
  const fits = (c: Chart): boolean => path.every(([a, b]) => {
    const p = map(a, b);
    return Math.abs(p[c.a] - a) < CHART_EPS && Math.abs(p[c.b] - b) < CHART_EPS;
  });
  return CHARTS.find(fits) ?? null;
}

function lerp(p: Corner, q: Corner, t: number): Corner {
  return {
    a: p.a + (q.a - p.a) * t,
    b: p.b + (q.b - p.b) * t,
    w0: p.w0 + (q.w0 - p.w0) * t,
    w1: p.w1 + (q.w1 - p.w1) * t,
    w2: p.w2 + (q.w2 - p.w2) * t,
  };
}

function area(poly: readonly Corner[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    sum += p.a * q.b - q.a * p.b;
  }
  return Math.abs(sum) * 0.5;
}

/** Divide um polígono convexo pela reta p→q: [lado esquerdo, lado direito]. */
function split(poly: readonly Corner[], p: Pt, q: Pt): [Corner[], Corner[]] {
  const left: Corner[] = [];
  const right: Corner[] = [];
  const side = (c: Corner): number => (q[0] - p[0]) * (c.b - p[1]) - (q[1] - p[1]) * (c.a - p[0]);
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i];
    const next = poly[(i + 1) % poly.length];
    const sc = side(cur);
    const sn = side(next);
    if (sc >= 0) left.push(cur);
    if (sc <= 0) right.push(cur);
    if ((sc > 0 && sn < 0) || (sc < 0 && sn > 0)) {
      const hit = lerp(cur, next, sc / (sc - sn));
      left.push(hit);
      right.push(hit);
    }
  }
  return [left, right];
}

/** Subtrai um quadrilátero convexo anti-horário; devolve o polígono intacto se eles não se tocam. */
function subtract(poly: Corner[], quad: readonly Pt[]): Corner[][] {
  const kept: Corner[][] = [];
  let rest = poly;
  for (let i = 0; i < quad.length; i++) {
    const [inside, outside] = split(rest, quad[i], quad[(i + 1) % quad.length]);
    if (inside.length < 3 || area(inside) < MIN_AREA) return [poly];
    if (outside.length >= 3 && area(outside) >= MIN_AREA) kept.push(outside);
    rest = inside;
  }
  return kept;
}

function counterClockwise(quad: readonly Pt[]): Pt[] {
  let sum = 0;
  for (let i = 0; i < quad.length; i++) {
    const p = quad[i];
    const q = quad[(i + 1) % quad.length];
    sum += p[0] * q[1] - q[0] * p[1];
  }
  return sum >= 0 ? [...quad] : [...quad].reverse();
}

export function slotQuads(left: readonly Pt[], right: readonly Pt[]): Pt[][] {
  return left.slice(1).map((p, i) => counterClockwise([left[i], right[i], right[i + 1], p]));
}

/** Abre a fenda de verdade: corta os triângulos que passam por ela e mantém o sombreado do resto. */
export function carveGeometry(geo: THREE.BufferGeometry, slot: Slot): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const { a: ia, b: ib, axis } = slot.chart;
  const quads = slot.quads.map((quad) => ({
    quad,
    loA: Math.min(...quad.map((p) => p[0])),
    hiA: Math.max(...quad.map((p) => p[0])),
    loB: Math.min(...quad.map((p) => p[1])),
    hiB: Math.max(...quad.map((p) => p[1])),
  }));
  const names = Object.keys(geo.attributes);
  const out: Record<string, number[]> = Object.fromEntries(names.map((n) => [n, []]));
  const coord = (i: number, c: number): number => pos.getComponent(i, c);
  const emit = (tri: number, w0: number, w1: number, w2: number): void => {
    for (const name of names) {
      const attr = geo.getAttribute(name);
      for (let k = 0; k < attr.itemSize; k++) {
        out[name].push(attr.getComponent(tri, k) * w0 + attr.getComponent(tri + 1, k) * w1 + attr.getComponent(tri + 2, k) * w2);
      }
    }
  };
  let changed = false;
  for (let tri = 0; tri < pos.count; tri += 3) {
    const as = [coord(tri, ia), coord(tri + 1, ia), coord(tri + 2, ia)];
    const bs = [coord(tri, ib), coord(tri + 1, ib), coord(tri + 2, ib)];
    const loA = Math.min(...as);
    const hiA = Math.max(...as);
    const loB = Math.min(...bs);
    const hiB = Math.max(...bs);
    const near = quads.filter((q) => q.hiA >= loA && q.loA <= hiA && q.hiB >= loB && q.loB <= hiB);
    let pieces: Corner[][] | null = null;
    if (near.length > 0) {
      const ca = (as[0] + as[1] + as[2]) / 3;
      const cb = (bs[0] + bs[1] + bs[2]) / 3;
      const height = ((coord(tri, axis) + coord(tri + 1, axis) + coord(tri + 2, axis)) / 3 - slot.map(ca, cb)[axis]) * slot.outward;
      if (height > -slot.below && height < slot.above) {
        const whole: Corner[] = [
          { a: as[0], b: bs[0], w0: 1, w1: 0, w2: 0 },
          { a: as[1], b: bs[1], w0: 0, w1: 1, w2: 0 },
          { a: as[2], b: bs[2], w0: 0, w1: 0, w2: 1 },
        ];
        if (area(whole) >= MIN_AREA) {
          pieces = [whole];
          for (const q of near) pieces = pieces.flatMap((piece) => subtract(piece, q.quad));
          if (pieces.length === 1 && pieces[0] === whole) pieces = null;
        }
      }
    }
    if (!pieces) {
      emit(tri, 1, 0, 0);
      emit(tri, 0, 1, 0);
      emit(tri, 0, 0, 1);
      continue;
    }
    changed = true;
    for (const piece of pieces) {
      for (let i = 1; i < piece.length - 1; i++) {
        for (const c of [piece[0], piece[i], piece[i + 1]]) emit(tri, c.w0, c.w1, c.w2);
      }
    }
  }
  if (!changed) return geo;
  const carved = new THREE.BufferGeometry();
  for (const name of names) {
    carved.setAttribute(name, new THREE.BufferAttribute(new Float32Array(out[name]), geo.getAttribute(name).itemSize));
  }
  geo.dispose();
  return carved;
}
