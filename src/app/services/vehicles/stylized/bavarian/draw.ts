import * as THREE from 'three';
import { Pt } from '../types';
import { PartBin, addChamfer, extrudeProfile, roundCorners } from '../kit';
import { positionPoints } from '../../shared/shared';

/**
 * Painel plano desenhado em XY e extrudado em Z, com chanfro em todo o
 * contorno. Usado em grades, faróis, lanternas e placas.
 */
export function facePanel(outline: readonly Pt[], depth: number, bevel: number, z: number, x: number = 0): THREE.BufferGeometry {
  return extrudeProfile(outline, depth, bevel).rotateY(Math.PI / 2).translate(x, 0, z);
}

/** Polígono plano em XY (normal em ±Z), para os overlays de luz. */
export function flatShape(points: readonly Pt[], z: number, facing: number): THREE.BufferGeometry {
  const geo = new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))));
  if (facing < 0) geo.rotateY(Math.PI);
  return geo.translate(0, 0, z);
}

/** Painel lateral: caixa chanfrada cuja face externa fica em `outerX`. */
export function sidePanel(
  bin: PartBin,
  color: number,
  side: number,
  outerX: number,
  thick: number,
  z0: number,
  z1: number,
  y0: number,
  y1: number,
  bevel: number = 0,
): void {
  const cx = side * (outerX - thick / 2);
  const cy = (y0 + y1) / 2;
  const cz = (z0 + z1) / 2;
  if (bevel > 0) addChamfer(bin, color, [cx, cy, cz], [thick, y1 - y0, z1 - z0], bevel);
  else bin.add(new THREE.BoxGeometry(thick, y1 - y0, z1 - z0).translate(cx, cy, cz), color);
}

/** Box inclinada entre dois pontos do perfil lateral (para-brisa, vidro traseiro). */
export function rakedBox(
  bin: PartBin,
  color: number,
  from: Pt,
  to: Pt,
  width: number,
  thickness: number,
  off: number,
  x: number = 0,
): void {
  const { theta, midZ, midY, len, ny, nz } = positionPoints(from, to);
  const geo = new THREE.BoxGeometry(width, thickness, len)
    .rotateX(theta)
    .translate(x, midY + ny * off, midZ + nz * off);
  bin.add(geo, color);
}

/** Placa plana inclinada (vidro), sem espessura. */
export function rakedPlane(bin: PartBin, color: number, from: Pt, to: Pt, width: number, off: number): void {
  const { midZ, midY, len, ny, nz } = positionPoints(from, to);
  const geo = new THREE.PlaneGeometry(width, len)
    .rotateX(Math.atan2(-ny, nz))
    .translate(0, midY + ny * off, midZ + nz * off);
  bin.add(geo, color);
}

/** Disco luminoso virado para a frente (dir = 1) ou para trás (dir = -1). */
export function faceDisc(
  bin: PartBin,
  color: number,
  x: number,
  y: number,
  z: number,
  radius: number,
  depth: number,
  segments: number,
  dir: number,
): void {
  const geo = new THREE.CylinderGeometry(radius, radius, depth, segments).rotateX(Math.PI / 2);
  bin.add(dir > 0 ? geo.translate(x, y, z + depth / 2) : geo.translate(x, y, z - depth / 2), color);
}

/** Anel cromado em volta de uma lente. */
export function faceRing(
  bin: PartBin,
  color: number,
  x: number,
  y: number,
  z: number,
  radius: number,
  width: number,
  segments: number,
  dir: number,
): void {
  const geo = new THREE.RingGeometry(radius, radius + width, segments);
  if (dir < 0) geo.rotateY(Math.PI);
  bin.add(geo.translate(x, y, z), color);
}

/** Retângulo de cantos arredondados no plano XY, pronto para `facePanel`. */
export function roundedRect(x0: number, x1: number, y0: number, y1: number, r: number): Pt[] {
  return roundCorners(
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
    r,
    4,
  );
}
