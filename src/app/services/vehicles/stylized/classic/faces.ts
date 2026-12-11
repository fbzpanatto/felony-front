import * as THREE from 'three';
import { Pt, Pt3, SIDES } from '../types';
import { PartBin, conformPatch, orientLoft, roundCorners } from '../kit';
import { C } from '../passenger/materials';
import { CapFrame, EndCap } from '../passenger/cap';
import { SurfaceMap, capFaceMap } from '../passenger/groove';

export { rounded, addPatch, addCentre, overlayOf, patchSide } from '../passenger/patch';
export { bumperSurface } from '../passenger/bumper';

/** Ordem de profundidade das peças de face: cada camada fica na frente da anterior. */
export const FACE = {
  housing: 0.004,
  frame: 0.006,
  grille: 0.005,
  slat: 0.009,
  lens: 0.008,
  drl: 0.011,
  overlay: 0.014,
  reverse: 0.016,
  blinker: 0.018,
  plate: 0.007,
} as const;

export function faceMap(frame: CapFrame, cap: EndCap): SurfaceMap {
  return capFaceMap(frame, cap);
}

/** Recorte retangular arredondado em coordenadas (y, x) da face. */
export function faceRect(y0: number, y1: number, x0: number, x1: number, radius: number): Pt[] {
  return roundCorners([[y0, x0], [y1, x0], [y1, x1], [y0, x1]], radius, 3);
}

/** Círculo em coordenadas (a, b) da face, útil para ponteiras e bocais redondos. */
export function faceCircle(a: number, b: number, radius: number, segments: number = 20): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < segments; i++) {
    const t = (i / segments) * Math.PI * 2;
    out.push([a + Math.cos(t) * radius, b + Math.sin(t) * radius]);
  }
  return out;
}

/** Superfície de uma face conformada sobre qualquer `SurfaceMap` (tampa ou para-choque). */
export function addMapPatch(
  bin: PartBin,
  map: SurfaceMap,
  outline: readonly Pt[],
  lift: number,
  color: number,
  rows: number = 4,
  cols: number = 10,
): void {
  const at = (a: number, b: number): Pt3 => map.at(a, b, lift);
  const geo = orientLoft(
    conformPatch(outline, at, rows, cols),
    [map.outside[0] * 50, map.outside[1] * 50 + 0.7, map.outside[2] * 50],
    1,
  );
  bin.add(geo, color);
}

/** Ponteira de escapamento oca: tubo aberto, aro cromado e fundo escuro. */
export function addExhaust(trim: PartBin, x: number, y: number, z: number, radius: number, depth: number = 0.16): void {
  const geo = new THREE.CylinderGeometry(radius, radius, depth, 16, 1, true).rotateX(Math.PI / 2).translate(x, y, z);
  trim.add(geo, C.skirtStrip);
  trim.add(new THREE.TorusGeometry(radius, radius * 0.16, 5, 16).translate(x, y, z - depth / 2), C.chrome);
  trim.add(new THREE.CircleGeometry(radius * 0.86, 16).rotateY(Math.PI).translate(x, y, z - depth / 2 + 0.01), C.arch);
}

/** Quatro ponteiras: duas por lado, afastadas `gap` da primeira. */
export function addExhaustQuad(trim: PartBin, x: number, y: number, z: number, radius: number, depth: number, gap: number): void {
  for (const side of SIDES) {
    addExhaust(trim, side * x, y, z, radius, depth);
    addExhaust(trim, side * (x + gap), y, z, radius, depth);
  }
}

export function sidePair(outline: readonly Pt[]): Pt[][] {
  return SIDES.map((side) => outline.map(([a, b]): Pt => [a, side * b]));
}
