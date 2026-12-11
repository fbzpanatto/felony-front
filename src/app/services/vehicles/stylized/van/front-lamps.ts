import * as THREE from 'three';
import { PartBin, addBox, mergeAll, polygonSpan, roundCorners } from '../kit';
import { Pt, SIDES } from '../types';
import { Dims } from './constants';
import { C } from './materials';
import { inset } from './draw';

const LAMP_INNER_GAP = 0.05;
const LAMP_OUTER_INSET = 0.14;
const LAMP_BELOW = 0.085;
const LAMP_ABOVE = 0.10;
const LAMP_NOSE_GAP = 0.05;
const LAMP_RADIUS = 0.03;
const LAMP_BEZEL = 0.016;
const BEZEL_DEPTH = 0.03;
const HOUSING_DEPTH = 0.012;
const EMBED = 0.004;
const BIG_LENS = 0.046;
const SMALL_LENS = 0.034;
const CUP_RIM = 0.014;
const LENS_Z = 0.014;
const DRL_W = 0.018;
const BLINKER_W = 0.02;
const STRIP_Z = 0.012;
const STRIP_DEPTH = 0.008;
const OVERLAY_LIFT = 0.002;

const GRILLE_HALF = 0.60;
const GRILLE_TAPER = 0.06;
const GRILLE_BUMPER_GAP = 0.04;
const GRILLE_NOSE_GAP = 0.08;
const GRILLE_RADIUS = 0.035;
const GRILLE_SURROUND = 0.022;
const GRILLE_BARS = 3;
const GRILLE_BAR_H = 0.042;
const GRILLE_MESH_STEP = 0.032;

interface LampBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

function lampBox(d: Dims): LampBox {
  return {
    x0: d.shellX - GRILLE_HALF + LAMP_INNER_GAP,
    x1: d.shellX - LAMP_OUTER_INSET,
    y0: d.lampY - LAMP_BELOW,
    y1: Math.min(d.noseTop - LAMP_NOSE_GAP, d.lampY + LAMP_ABOVE),
  };
}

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

function ribbon(path: readonly Pt[], width: number): Pt[] {
  const left: Pt[] = [];
  const right: Pt[] = [];
  path.forEach((cur, i) => {
    const prev = path[Math.max(0, i - 1)];
    const next = path[Math.min(path.length - 1, i + 1)];
    const len = Math.hypot(next[0] - prev[0], next[1] - prev[1]) || 1;
    const nx = -(next[1] - prev[1]) / len;
    const ny = (next[0] - prev[0]) / len;
    left.push([cur[0] + (nx * width) / 2, cur[1] + (ny * width) / 2]);
    right.push([cur[0] - (nx * width) / 2, cur[1] - (ny * width) / 2]);
  });
  return [...left, ...right.reverse()];
}

function lampOutline(b: LampBox): Pt[] {
  return roundCorners([
    [b.x0, b.y0 + 0.02],
    [b.x1 - 0.05, b.y0],
    [b.x1, b.y0 + 0.05],
    [b.x1, b.y1],
    [b.x0 + 0.09, b.y1 - 0.006],
    [b.x0, b.y1 - 0.055],
  ], LAMP_RADIUS, 3);
}

function lenses(b: LampBox): [Pt, number][] {
  const w = b.x1 - b.x0;
  const cy = (b.y0 + b.y1) / 2 + 0.008;
  return [[[b.x0 + 0.34 * w, cy], BIG_LENS], [[b.x0 + 0.66 * w, cy + 0.006], SMALL_LENS]];
}

function drlPath(b: LampBox): Pt[] {
  return [[b.x0 + 0.07, b.y0 + 0.032], [b.x1 - 0.06, b.y0 + 0.026], [b.x1 - 0.026, b.y0 + 0.06], [b.x1 - 0.026, b.y1 - 0.03]];
}

function blinkerPath(b: LampBox): Pt[] {
  return [[b.x0 + 0.11, b.y1 - 0.03], [b.x1 - 0.07, b.y1 - 0.022]];
}

export function addFrontLamps(trim: PartBin, d: Dims): void {
  const z = d.frontSurf;
  const b = lampBox(d);
  for (const side of SIDES) {
    const outer = mirror(lampOutline(b), side);
    const inner = inset(outer, LAMP_BEZEL);
    trim.add(frontShape(outer, [inner], z - EMBED, BEZEL_DEPTH + EMBED), C.lampHousing);
    trim.add(frontShape(inner, [], z - EMBED, HOUSING_DEPTH + EMBED), C.lampBack);
    for (const [[x, y], r] of lenses(b)) {
      trim.add(new THREE.CylinderGeometry(r + CUP_RIM, r + CUP_RIM, 0.012, 20, 1, true).rotateX(Math.PI / 2).translate(side * x, y, z + HOUSING_DEPTH), C.slat);
      trim.add(new THREE.RingGeometry(r, r + CUP_RIM, 20).translate(side * x, y, z + HOUSING_DEPTH + 0.002), C.chrome);
      trim.add(new THREE.CircleGeometry(r, 20).translate(side * x, y, z + LENS_Z), C.lens);
    }
    trim.add(frontShape(mirror(ribbon(drlPath(b), DRL_W), side), [], z + STRIP_Z, STRIP_DEPTH), C.drl);
    trim.add(frontShape(mirror(ribbon(blinkerPath(b), BLINKER_W), side), [], z + STRIP_Z, STRIP_DEPTH), C.amber);
  }
}

export function headLampOverlay(d: Dims): THREE.BufferGeometry {
  const z = d.frontSurf;
  const b = lampBox(d);
  return mergeAll(SIDES.flatMap((side) => [
    ...lenses(b).map(([[x, y], r]) => new THREE.CircleGeometry(r, 20).toNonIndexed().translate(side * x, y, z + LENS_Z + OVERLAY_LIFT)),
    flatShape(mirror(ribbon(drlPath(b), DRL_W), side), z + STRIP_Z + STRIP_DEPTH + OVERLAY_LIFT),
  ]));
}

export function frontBlinkerOverlay(d: Dims, side: number): THREE.BufferGeometry {
  return flatShape(mirror(ribbon(blinkerPath(lampBox(d)), BLINKER_W), side), d.frontSurf + STRIP_Z + STRIP_DEPTH + OVERLAY_LIFT);
}

export function addFrontGrille(trim: PartBin, d: Dims): void {
  const z = d.frontSurf;
  const y0 = d.bumperTop + GRILLE_BUMPER_GAP;
  const y1 = d.noseTop - GRILLE_NOSE_GAP;
  const top = d.shellX - GRILLE_HALF;
  const low = top - GRILLE_TAPER;
  const grille = roundCorners([[-low, y0], [low, y0], [top, y1 - 0.05], [top - 0.04, y1], [-(top - 0.04), y1], [-top, y1 - 0.05]], GRILLE_RADIUS, 3);
  const outer = inset(grille, -GRILLE_SURROUND);
  trim.add(frontShape(outer, [grille], z - EMBED, 0.026 + EMBED), C.lampHousing);
  trim.add(frontShape(grille, [], z - EMBED, 0.004 + EMBED), C.grille);
  const spanOf = (y: number): Pt | null => polygonSpan(grille.map(([x, gy]): Pt => [gy, x]), y);
  for (let y = y0 + GRILLE_MESH_STEP / 2; y < y1; y += GRILLE_MESH_STEP) {
    const span = spanOf(y);
    if (span) addBox(trim, C.lampBack, [0, y, z + 0.008], [span[1] - span[0] - 0.02, 0.008, 0.008]);
  }
  for (let i = 0; i < GRILLE_BARS; i++) {
    const y = y0 + ((y1 - y0) * (i + 1)) / (GRILLE_BARS + 1);
    const span = spanOf(y);
    if (!span) continue;
    addBox(trim, i === 1 ? C.chrome : C.slat, [0, y, z + 0.016], [span[1] - span[0] - 0.04, GRILLE_BAR_H, 0.022]);
  }
}
