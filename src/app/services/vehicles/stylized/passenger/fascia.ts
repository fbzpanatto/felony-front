import * as THREE from 'three';
import { Pt, Pt3 } from '../types';
import { PartBin, conformPatch, loftSurface, orientLoft } from '../kit';
import { SurfaceMap } from './groove';
import { offsetOutline } from './glass';
import { C } from './materials';

/**
 * Recorta um triângulo por vez contra cada abertura convexa, interpolando normais e cores originais.
 * Usado para furar o capô/traseira e o para-choque antes de assentar as lanternas no vão.
 */
export function cutOpenings(source: THREE.BufferGeometry, holes: readonly Pt[][]): THREE.BufferGeometry {
  const geo = source.index ? source.toNonIndexed() : source;
  const names = Object.keys(geo.attributes);
  const sizes = names.map((n) => geo.getAttribute(n).itemSize);
  const offsets = sizes.map((_, i) => sizes.slice(0, i).reduce((a, b) => a + b, 0));
  const pos = offsets[names.indexOf('position')];
  const output: number[][] = names.map(() => []);
  const split = (poly: number[][], a: Pt, b: Pt, sign: number): [number[][], number[][]] => {
    const distance = (v: number[]) => sign * ((b[1] - a[1]) * (v[pos + 1] - a[0]) - (b[0] - a[0]) * (v[pos] - a[1]));
    const inside: number[][] = [], outside: number[][] = [];
    for (let i = 0; i < poly.length; i++) {
      const v = poly[i], w = poly[(i + 1) % poly.length], dv = distance(v), dw = distance(w);
      (dv >= 0 ? inside : outside).push(v);
      if ((dv >= 0) !== (dw >= 0)) {
        const t = dv / (dv - dw), q = v.map((n, k) => n + (w[k] - n) * t);
        inside.push(q); outside.push(q);
      }
    }
    return [inside, outside];
  };
  const count = geo.getAttribute('position').count;
  for (let i = 0; i < count; i += 3) {
    let polys: number[][][] = [Array.from({ length: 3 }, (_, j) => names.flatMap((n, k) => Array.from({ length: sizes[k] }, (_, c) => geo.getAttribute(n).array[(i + j) * sizes[k] + c])))];
    for (const hole of holes) {
      const area = hole.reduce((s, a, j) => { const b = hole[(j + 1) % hole.length]; return s + a[1] * b[0] - b[1] * a[0]; }, 0);
      const next: number[][][] = [];
      const xs = hole.map((p) => p[1]), ys = hole.map((p) => p[0]);
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      for (const poly of polys) {
        if (poly.every((v) => v[pos] < minX) || poly.every((v) => v[pos] > maxX) || poly.every((v) => v[pos + 1] < minY) || poly.every((v) => v[pos + 1] > maxY)) { next.push(poly); continue; }
        let remaining = poly;
        for (let j = 0; j < hole.length && remaining.length >= 3; j++) {
          const [inside, outside] = split(remaining, hole[j], hole[(j + 1) % hole.length], Math.sign(area));
          if (outside.length >= 3) next.push(outside);
          remaining = inside;
        }
      }
      polys = next;
    }
    for (const poly of polys) for (let j = 1; j + 1 < poly.length; j++) for (const v of [poly[0], poly[j], poly[j + 1]]) {
      for (let k = 0; k < names.length; k++) output[k].push(...v.slice(offsets[k], offsets[k] + sizes[k]));
    }
  }
  const result = new THREE.BufferGeometry();
  names.forEach((n, k) => result.setAttribute(n, new THREE.Float32BufferAttribute(output[k], sizes[k])));
  result.normalizeNormals();
  geo.dispose();
  if (geo !== source) source.dispose();
  return result;
}

function target(map: SurfaceMap): [number, number, number] {
  const p = map.at(0, 0, 0);
  return [p[0] + map.outside[0] * 20, p[1] + map.outside[1] * 20, p[2] + map.outside[2] * 20];
}

/** Volume maciço apoiado numa superfície: face frontal, face de fundo e a parede lateral entre as duas. */
export function solid(bin: PartBin, map: SurfaceMap, outline: readonly Pt[], back: number, front: number, color: number): void {
  const ys = outline.map((p) => p[0]), xs = outline.map((p) => p[1]);
  const rows = Math.max(3, Math.ceil((Math.max(...ys) - Math.min(...ys)) / 0.025));
  const cols = Math.max(3, Math.ceil((Math.max(...xs) - Math.min(...xs)) / 0.025));
  for (const [lift, sign] of [[front, 1], [back, -1]]) {
    bin.add(orientLoft(conformPatch(outline, (y, x) => map.at(y, x, lift), rows, cols), target(map), sign), color);
  }
  const dense: Pt[] = [];
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.025));
    for (let j = 0; j < n; j++) dense.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
  });
  const wall = loftSurface([back, front].map((z) => [...dense, dense[0]].map(([y, x]) => map.at(y, x, z))));
  const pos = wall.getAttribute('position'), nor = wall.getAttribute('normal');
  const mid = map.at((Math.min(...ys) + Math.max(...ys)) / 2, (Math.min(...xs) + Math.max(...xs)) / 2, (back + front) / 2);
  let score = 0;
  for (let i = 0; i < pos.count; i++) score += nor.getX(i) * (pos.getX(i) - mid[0]) + nor.getY(i) * (pos.getY(i) - mid[1]) + nor.getZ(i) * (pos.getZ(i) - mid[2]);
  if (score < 0) {
    const index = wall.getIndex()!;
    for (let i = 0; i < index.count; i += 3) { const b = index.getX(i + 1); index.setX(i + 1, index.getX(i + 2)); index.setX(i + 2, b); }
    for (let i = 0; i < nor.count; i++) nor.setXYZ(i, -nor.getX(i), -nor.getY(i), -nor.getZ(i));
  }
  bin.add(wall, color);
}

/** Vão rebaixado com aba pintada e parede interna escura, para grades, lanternas e nichos. */
export function pocket(bin: PartBin, map: SurfaceMap, outline: readonly Pt[], depth: number): void {
  const inner = offsetOutline(outline, -0.008);
  const stages = [{ p: offsetOutline(outline, 0.007), z: 0.004 }, { p: outline, z: 0.012 }, { p: inner, z: -depth }];
  for (let k = 0; k < 2; k++) {
    const rows = stages.slice(k, k + 2).map((s) => [...s.p, s.p[0]].map(([y, x]): Pt3 => map.at(y, x, s.z)));
    bin.add(orientLoft(loftSurface(rows), target(map), 1), k === 0 ? C.skirtStrip : C.lampHousing);
  }
  solid(bin, map, inner, -depth - 0.008, -depth, C.arch);
}

/** Lente circular afundada no nicho, com aro em degradê. */
export function projector(bin: PartBin, map: SurfaceMap, y: number, x: number, r: number): void {
  const sections = [[r, -0.005], [r * 0.88, -0.012], [r * 0.58, -0.032], [r * 0.30, -0.040]];
  const rows = sections.map(([radius, lift]) => Array.from({ length: 33 }, (_, j): Pt3 => { const a = j / 32 * Math.PI * 2; return map.at(y + Math.sin(a) * radius, x + Math.cos(a) * radius, lift); }));
  bin.add(orientLoft(loftSurface(rows), target(map), 1), C.cup);
  const disc = Array.from({ length: 32 }, (_, j): Pt => { const a = j / 32 * Math.PI * 2; return [y + Math.sin(a) * r * 0.31, x + Math.cos(a) * r * 0.31]; });
  solid(bin, map, disc, -0.04, -0.025, C.lens);
}

/** Contorno circular em coordenadas de superfície (a, b). */
export function circle(a: number, b: number, r: number, segments: number = 24): Pt[] {
  return Array.from({ length: segments }, (_, i): Pt => {
    const t = (i / segments) * Math.PI * 2;
    return [a + Math.sin(t) * r, b + Math.cos(t) * r];
  });
}

/** Espelha um contorno (a, b) para o lado `side` em x. */
export function mirror(p: readonly Pt[], side: number): Pt[] {
  return p.map(([a, b]): Pt => [a, b * side]);
}

export function pair(p: readonly Pt[]): Pt[][] {
  return [mirror(p, 1), mirror(p, -1)];
}
