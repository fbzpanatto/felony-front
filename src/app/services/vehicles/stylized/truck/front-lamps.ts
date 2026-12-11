import * as THREE from 'three';
import { PartBin, addBox, mergeAll, polygonSpan, roundCorners } from '../kit';
import { Pt, SIDES } from '../types';
import { Dims } from './dims';
import { C } from './materials';

const LAMP_OUTLINE: Pt[] = [[0.585, 0.86], [1.03, 0.835], [1.04, 1.07], [0.70, 1.11], [0.61, 1.03]];
const LAMP_RADIUS = 0.025;
const LAMP_BEZEL = 0.018;
const BEZEL_DEPTH = 0.034;
const HOUSING_DEPTH = 0.016;
const EMBED = 0.004;
const PROJECTORS: Pt[] = [[0.79, 0.977], [0.925, 0.972]];
const LENS_R = 0.042;
const CUP_R = 0.058;
const LENS_Z = 0.016;
const DRL_PATH: Pt[] = [[0.71, 1.083], [1.005, 1.05], [0.998, 0.95]];
const DRL_W = 0.02;
const BLINKER_PATH: Pt[] = [[0.65, 0.889], [0.99, 0.869]];
const BLINKER_W = 0.022;
const STRIP_Z = 0.012;
const STRIP_DEPTH = 0.008;
const OVERLAY_LIFT = 0.002;

const GRILLE_OUTLINE: Pt[] = [[-0.54, 0.80], [0.54, 0.80], [0.56, 1.10], [0.70, 1.42], [-0.70, 1.42], [-0.56, 1.10]];
const GRILLE_RADIUS = 0.04;
const GRILLE_SURROUND = 0.022;
const GRILLE_SLATS = 7;
const GRILLE_SLAT_H = 0.028;
const GRILLE_ACCENT = 4;

const FOG_X = 0.70;
const FOG_W = 0.24;
const FOG_H = 0.07;

function mirror(points: readonly Pt[], side: number): Pt[] {
  return points.map(([x, y]): Pt => [side * x, y]);
}

function frontShape(outline: readonly Pt[], holes: readonly (readonly Pt[])[], z: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const hole of holes) shape.holes.push(new THREE.Path(hole.map(([x, y]) => new THREE.Vector2(x, y))));
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1, curveSegments: 1 }).translate(0, 0, z);
}

function flatShape(outline: readonly Pt[], z: number): THREE.BufferGeometry {
  return new THREE.ShapeGeometry(new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)))).toNonIndexed().translate(0, 0, z);
}

function inset(points: readonly Pt[], by: number): Pt[] {
  const cx = points.reduce((sum, [x]) => sum + x, 0) / points.length;
  const cy = points.reduce((sum, [, y]) => sum + y, 0) / points.length;
  const n = points.length;
  return points.map((cur, i): Pt => {
    const prev = points[(i + n - 1) % n];
    const next = points[(i + 1) % n];
    const inward = (a: Pt, b: Pt): Pt => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / len;
      const ny = (b[0] - a[0]) / len;
      const toward = (cx - a[0]) * nx + (cy - a[1]) * ny;
      return toward >= 0 ? [nx, ny] : [-nx, -ny];
    };
    const n0 = inward(prev, cur);
    const n1 = inward(cur, next);
    const mx = n0[0] + n1[0];
    const my = n0[1] + n1[1];
    const len = Math.hypot(mx, my) || 1;
    const scale = by / Math.max(0.5, (mx * n1[0] + my * n1[1]) / len);
    return [cur[0] + (mx / len) * scale, cur[1] + (my / len) * scale];
  });
}

function ribbon(path: readonly Pt[], width: number): Pt[] {
  const left: Pt[] = [];
  const right: Pt[] = [];
  path.forEach((cur, i) => {
    const prev = path[Math.max(0, i - 1)];
    const next = path[Math.min(path.length - 1, i + 1)];
    const len = Math.hypot(next[0] - prev[0], next[1] - prev[1]) || 1;
    const nx = -(next[1] - prev[1]) / len;
    const ny = (next[0] - prev[0]) / len;
    left.push([cur[0] + nx * width / 2, cur[1] + ny * width / 2]);
    right.push([cur[0] - nx * width / 2, cur[1] - ny * width / 2]);
  });
  return [...left, ...right.reverse()];
}

function lampOutline(side: number): Pt[] {
  return mirror(roundCorners(LAMP_OUTLINE, LAMP_RADIUS, 3), side);
}

function filletPath(path: readonly Pt[], radius: number, steps: number): Pt[] {
  const out: Pt[] = [path[0]];
  for (let i = 1; i < path.length - 1; i++) {
    const [prev, cur, next] = [path[i - 1], path[i], path[i + 1]];
    const toward = (p: Pt): Pt => {
      const len = Math.hypot(p[0] - cur[0], p[1] - cur[1]) || 1;
      const r = Math.min(radius, len * 0.45) / len;
      return [cur[0] + (p[0] - cur[0]) * r, cur[1] + (p[1] - cur[1]) * r];
    };
    const a = toward(prev);
    const b = toward(next);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const u = 1 - t;
      out.push([u * u * a[0] + 2 * u * t * cur[0] + t * t * b[0], u * u * a[1] + 2 * u * t * cur[1] + t * t * b[1]]);
    }
  }
  out.push(path[path.length - 1]);
  return out;
}

function drl(side: number): Pt[] {
  return mirror(ribbon(filletPath(DRL_PATH, 0.03, 4), DRL_W), side);
}

function blinker(side: number): Pt[] {
  return mirror(ribbon(BLINKER_PATH, BLINKER_W), side);
}

export function addFrontLamps(trim: PartBin, d: Dims): void {
  const z = d.cabFront;
  for (const side of SIDES) {
    const outer = lampOutline(side);
    const inner = inset(outer, LAMP_BEZEL);
    trim.add(frontShape(outer, [inner], z - EMBED, BEZEL_DEPTH + EMBED), C.chrome);
    trim.add(frontShape(inner, [], z - EMBED, HOUSING_DEPTH - 0.004 + EMBED), C.frame);
    for (const [x, y] of PROJECTORS) {
      trim.add(new THREE.CylinderGeometry(CUP_R, CUP_R, 0.012, 20, 1, true).rotateX(Math.PI / 2).translate(side * x, y, z + HOUSING_DEPTH - 0.004), C.slat);
      trim.add(new THREE.RingGeometry(LENS_R, CUP_R, 20).translate(side * x, y, z + HOUSING_DEPTH - 0.002), C.chrome);
      trim.add(new THREE.CircleGeometry(LENS_R, 20).translate(side * x, y, z + LENS_Z), C.lens);
    }
    trim.add(frontShape(drl(side), [], z + STRIP_Z, STRIP_DEPTH), C.lens);
    trim.add(frontShape(blinker(side), [], z + STRIP_Z, STRIP_DEPTH), C.amber);
  }
}

export function headLampOverlay(d: Dims): THREE.BufferGeometry {
  const z = d.cabFront;
  return mergeAll(SIDES.flatMap((side) => [
    ...PROJECTORS.map(([x, y]) => new THREE.CircleGeometry(LENS_R, 20).toNonIndexed().translate(side * x, y, z + LENS_Z + OVERLAY_LIFT)),
    flatShape(drl(side), z + STRIP_Z + STRIP_DEPTH + OVERLAY_LIFT),
  ]));
}

export function frontBlinkerOverlay(d: Dims, side: number): THREE.BufferGeometry {
  return flatShape(blinker(side), d.cabFront + STRIP_Z + STRIP_DEPTH + OVERLAY_LIFT);
}

export function addFrontGrille(trim: PartBin, d: Dims): void {
  const z = d.cabFront;
  const grille = roundCorners(GRILLE_OUTLINE, GRILLE_RADIUS, 3);
  const outer = inset(grille, -GRILLE_SURROUND);
  trim.add(frontShape(outer, [grille], z - EMBED, 0.03 + EMBED), C.chrome);
  trim.add(frontShape(grille, [], z - EMBED, 0.004 + EMBED), C.grilleBack);
  const spanOf = (y: number): Pt | null => polygonSpan(grille.map(([x, gy]): Pt => [gy, x]), y);
  const y0 = 0.80 + 0.06;
  const y1 = 1.42 - 0.06;
  for (let i = 0; i < GRILLE_SLATS; i++) {
    const y = y0 + (y1 - y0) * i / (GRILLE_SLATS - 1);
    const span = spanOf(y);
    if (!span) continue;
    const width = span[1] - span[0] - 0.05;
    addBox(trim, i === GRILLE_ACCENT ? C.chrome : C.slat, [0, y, z + 0.014], [width, GRILLE_SLAT_H, 0.02]);
  }
}

export function addFrontFogLamps(trim: PartBin, bumperFront: number, y: number): void {
  for (const side of SIDES) {
    addBox(trim, C.grilleBack, [side * FOG_X, y, bumperFront - 0.006], [FOG_W, FOG_H, 0.02]);
    addBox(trim, C.chrome, [side * FOG_X, y, bumperFront + 0.002], [FOG_W - 0.03, 0.034, 0.006]);
    addBox(trim, C.lens, [side * FOG_X, y, bumperFront + 0.006], [FOG_W - 0.05, 0.022, 0.004]);
  }
}
